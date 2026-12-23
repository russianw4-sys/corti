import type { NextFunction, Request, Response } from 'express';

/**
 * Bezpečnostní vrstva serveru:
 * - Allowlist povolených e-mailů výhradně z proměnné prostředí ALLOWED_EMAILS
 * - Kontrola ověřeného e-mailu (`email_verified === true`)
 * - Limit požadavků (rate limiting) zvlášť pro přihlášeného uživatele (UID) i pro IP adresu
 * - Produkční hlavičky a kontrola původu pro NODE_ENV=production
 */

export interface TokenUserLike {
  readonly uid?: string;
  readonly email?: string;
  readonly email_verified?: boolean;
}

export type EmailAuthResult =
  | { readonly ok: true; readonly email: string }
  | { readonly ok: false; readonly status: 403; readonly code: string; readonly error: string };

export function parseAllowedEmails(rawEnv: string | undefined = process.env.ALLOWED_EMAILS): Set<string> {
  if (!rawEnv || typeof rawEnv !== 'string') {
    return new Set();
  }
  const items = rawEnv
    .split(/[,;\s]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length >= 3 && entry.includes('@'));
  return new Set(items);
}

export function authorizeUserEmail(
  user: TokenUserLike | undefined,
  allowedEmails: ReadonlySet<string>,
): EmailAuthResult {
  if (allowedEmails.size === 0) {
    return {
      ok: false,
      status: 403,
      code: 'ALLOWLIST_NOT_CONFIGURED',
      error: 'Přístup odepřen: proměnná prostředí ALLOWED_EMAILS není nakonfigurována.',
    };
  }

  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (!email) {
    return {
      ok: false,
      status: 403,
      code: 'EMAIL_REQUIRED',
      error: 'Přístup odepřen: přihlášený účet neobsahuje e-mailovou adresu.',
    };
  }

  if (user?.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Přístup odepřen: e-mailová adresa není ověřena.',
    };
  }

  if (!allowedEmails.has(email)) {
    return {
      ok: false,
      status: 403,
      code: 'EMAIL_NOT_ALLOWED',
      error: 'Přístup odepřen: tento e-mail není na seznamu povolených uživatelů.',
    };
  }

  return { ok: true, email };
}

export function normalizeClientIp(rawIp: string | undefined | null): string {
  const s = (rawIp ?? '').trim();
  if (!s) return 'unknown';
  if (s.startsWith('::ffff:')) {
    return s.slice('::ffff:'.length);
  }
  return s;
}

export function extractClientIp(req: Pick<Request, 'ip' | 'socket'>): string {
  return normalizeClientIp(req.ip ?? req.socket?.remoteAddress ?? 'unknown');
}

export interface DualRateLimitConfig {
  readonly windowMs: number;
  readonly maxPerUser: number;
  readonly maxPerIp: number;
  readonly labelCs: string;
  readonly now?: () => number;
}

export type RateLimitDecision =
  | {
      readonly allowed: true;
      readonly remainingUser: number | null;
      readonly remainingIp: number;
      readonly resetAtMs: number;
    }
  | {
      readonly allowed: false;
      readonly scope: 'user' | 'ip';
      readonly retryAfterSec: number;
      readonly resetAtMs: number;
      readonly error: string;
    };

interface BucketState {
  count: number;
  resetAtMs: number;
}

export class DualKeyRateLimiter {
  private readonly ipBuckets = new Map<string, BucketState>();
  private readonly userBuckets = new Map<string, BucketState>();
  private readonly config: DualRateLimitConfig;
  private readonly nowFn: () => number;
  private opsSinceSweep = 0;

  constructor(config: DualRateLimitConfig) {
    this.config = config;
    this.nowFn = config.now ?? (() => Date.now());
  }

  private sweepExpired(now: number): void {
    this.opsSinceSweep += 1;
    if (this.opsSinceSweep < 250) return;
    this.opsSinceSweep = 0;
    for (const [k, v] of this.ipBuckets.entries()) {
      if (v.resetAtMs <= now) this.ipBuckets.delete(k);
    }
    for (const [k, v] of this.userBuckets.entries()) {
      if (v.resetAtMs <= now) this.userBuckets.delete(k);
    }
  }

  private getOrResetBucket(map: Map<string, BucketState>, key: string, now: number): BucketState {
    const existing = map.get(key);
    if (!existing || existing.resetAtMs <= now) {
      const fresh: BucketState = { count: 0, resetAtMs: now + this.config.windowMs };
      map.set(key, fresh);
      return fresh;
    }
    return existing;
  }

  check(input: { readonly ip: string; readonly uid?: string | null }): RateLimitDecision {
    const now = this.nowFn();
    this.sweepExpired(now);

    const ipKey = normalizeClientIp(input.ip);
    const ipBucket = this.getOrResetBucket(this.ipBuckets, ipKey, now);

    const uidKey = typeof input.uid === 'string' && input.uid.trim() ? input.uid.trim() : null;
    const userBucket = uidKey ? this.getOrResetBucket(this.userBuckets, uidKey, now) : null;

    if (userBucket && userBucket.count >= this.config.maxPerUser) {
      const retryAfterSec = Math.max(1, Math.ceil((userBucket.resetAtMs - now) / 1000));
      return {
        allowed: false,
        scope: 'user',
        retryAfterSec,
        resetAtMs: userBucket.resetAtMs,
        error: `Překročen limit požadavků pro uživatele (${this.config.labelCs}). Zkuste to znovu za ${retryAfterSec} s.`,
      };
    }

    if (ipBucket.count >= this.config.maxPerIp) {
      const retryAfterSec = Math.max(1, Math.ceil((ipBucket.resetAtMs - now) / 1000));
      return {
        allowed: false,
        scope: 'ip',
        retryAfterSec,
        resetAtMs: ipBucket.resetAtMs,
        error: `Překročen limit požadavků z vaší IP adresy (${this.config.labelCs}). Zkuste to znovu za ${retryAfterSec} s.`,
      };
    }

    ipBucket.count += 1;
    if (userBucket) {
      userBucket.count += 1;
    }

    return {
      allowed: true,
      remainingIp: Math.max(0, this.config.maxPerIp - ipBucket.count),
      remainingUser: userBucket ? Math.max(0, this.config.maxPerUser - userBucket.count) : null,
      resetAtMs: userBucket
        ? Math.min(userBucket.resetAtMs, ipBucket.resetAtMs)
        : ipBucket.resetAtMs,
    };
  }
}

export interface RateLimitAuthenticatedRequest extends Request {
  user?: {
    uid?: string;
    email?: string;
    email_verified?: boolean;
  };
}

export function createDualRateLimitMiddleware(limiter: DualKeyRateLimiter) {
  return (req: RateLimitAuthenticatedRequest, res: Response, next: NextFunction): void => {
    const decision = limiter.check({
      ip: extractClientIp(req),
      uid: req.user?.uid ?? null,
    });

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSec));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: decision.error,
        code: 'RATE_LIMIT_EXCEEDED',
        scope: decision.scope,
        retryAfterSec: decision.retryAfterSec,
      });
      return;
    }

    const effectiveRemaining =
      decision.remainingUser !== null
        ? Math.min(decision.remainingUser, decision.remainingIp)
        : decision.remainingIp;
    res.setHeader('X-RateLimit-Remaining', String(effectiveRemaining));
    next();
  };
}

export function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function applySecurityHeadersMiddleware(isProd: boolean) {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), interest-cohort=()');
    if (isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

export function isTrustedApiOrigin(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader: string | undefined,
  appUrl: string | undefined,
): boolean {
  if (!originHeader) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  if (hostHeader) allowedHosts.add(hostHeader.trim().toLowerCase());
  if (forwardedHostHeader) {
    for (const part of forwardedHostHeader.split(',')) {
      const h = part.trim().toLowerCase();
      if (h) allowedHosts.add(h);
    }
  }
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // ignore invalid APP_URL
    }
  }

  return allowedHosts.has(parsedOrigin.host.toLowerCase());
}

export function createApiOriginGuardMiddleware(
  isProd: boolean,
  getAppUrl: () => string | undefined = () => process.env.APP_URL,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!isProd) {
      next();
      return;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    const fwdHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined;

    if (!isTrustedApiOrigin(origin, host, fwdHost, getAppUrl())) {
      res.status(403).json({
        error: 'Požadavek z nepovoleného původu (Origin) byl v produkčním režimu zablokován.',
        code: 'FORBIDDEN_ORIGIN',
      });
      return;
    }
    next();
  };
}

export function formatSafeServerError(err: unknown, isProd: boolean, fallbackCs: string): string {
  if (isProd) return fallbackCs;
  return err instanceof Error ? err.message : fallbackCs;
}
