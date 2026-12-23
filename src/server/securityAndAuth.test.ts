import http from 'node:http';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { afterEach, describe, expect, it } from 'vitest';
import { createRequireAuthMiddleware } from '../middleware/auth';
import { authenticateLiveWsRequest } from './liveWsBridge';
import {
  applySecurityHeadersMiddleware,
  createApiOriginGuardMiddleware,
  createDualRateLimitMiddleware,
  DualKeyRateLimiter,
  formatSafeServerError,
  isTrustedApiOrigin,
  parseAllowedEmails,
} from './security';

function makeDecodedToken(overrides: Partial<DecodedIdToken> = {}): DecodedIdToken {
  return {
    aud: 'test-project',
    auth_time: 1_700_000_000,
    exp: 1_900_000_000,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: 1_700_000_000,
    iss: 'https://securetoken.google.com/test-project',
    sub: overrides.uid ?? 'uid-allowed',
    uid: overrides.uid ?? 'uid-allowed',
    email: 'allowed@firm.cz',
    email_verified: true,
    ...overrides,
  };
}

async function startTestApp(app: express.Express): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  return await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('server/security & auth rejection tests', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  function buildSecuredTestApp(options: {
    allowedRaw?: string;
    isProd?: boolean;
    maxPerUser?: number;
    maxPerIp?: number;
    tokenMap?: Record<string, DecodedIdToken>;
  } = {}) {
    const tokenMap = options.tokenMap ?? {
      'valid-token': makeDecodedToken({ uid: 'u1', email: 'allowed@firm.cz', email_verified: true }),
      'valid-token-u2': makeDecodedToken({ uid: 'u2', email: 'second@firm.cz', email_verified: true }),
      'foreign-token': makeDecodedToken({ uid: 'u-foreign', email: 'cizi@other.cz', email_verified: true }),
      'unverified-token': makeDecodedToken({ uid: 'u-unv', email: 'allowed@firm.cz', email_verified: false }),
    };

    const allowedSet = parseAllowedEmails(
      options.allowedRaw !== undefined ? options.allowedRaw : 'allowed@firm.cz, second@firm.cz',
    );
    const limiter = new DualKeyRateLimiter({
      windowMs: 60_000,
      maxPerUser: options.maxPerUser ?? 5,
      maxPerIp: options.maxPerIp ?? 10,
      labelCs: 'test-limiter',
    });

    const authMw = createRequireAuthMiddleware({
      verifyIdToken: async (token) => {
        const match = tokenMap[token];
        if (!match) {
          throw new Error('Invalid token');
        }
        return match;
      },
      getAllowedEmails: () => allowedSet,
    });
    const rlMw = createDualRateLimitMiddleware(limiter);

    const app = express();
    app.set('trust proxy', 1);
    app.use(applySecurityHeadersMiddleware(Boolean(options.isProd)));
    app.use('/api', createApiOriginGuardMiddleware(Boolean(options.isProd), () => 'https://app.firm.cz'));
    app.use(express.json());
    app.post('/api/gemini/chat', authMw, rlMw, (_req, res) => {
      res.json({ ok: true });
    });
    app.get('/api/sql/projects', authMw, rlMw, (_req, res) => {
      res.json({ ok: true, items: [] });
    });
    return app;
  }

  it('rejects unauthenticated requests (401) on both /api/gemini/* and /api/sql/*', async () => {
    const app = buildSecuredTestApp();
    const { server, baseUrl } = await startTestApp(app);
    servers.push(server);

    const resGemini = await fetch(`${baseUrl}/api/gemini/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'test' }),
    });
    expect(resGemini.status).toBe(401);
    const bodyGemini = (await resGemini.json()) as { code: string };
    expect(bodyGemini.code).toBe('UNAUTHORIZED_MISSING_TOKEN');

    const resSql = await fetch(`${baseUrl}/api/sql/projects`);
    expect(resSql.status).toBe(401);
    const bodySql = (await resSql.json()) as { code: string };
    expect(bodySql.code).toBe('UNAUTHORIZED_MISSING_TOKEN');

    const resBadToken = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: { Authorization: 'Bearer forged-token' },
    });
    expect(resBadToken.status).toBe(401);
    const bodyBad = (await resBadToken.json()) as { code: string };
    expect(bodyBad.code).toBe('UNAUTHORIZED_INVALID_TOKEN');
  });

  it('rejects foreign email, unverified email, and empty ALLOWED_EMAILS allowlist (403)', async () => {
    const app = buildSecuredTestApp();
    const { server, baseUrl } = await startTestApp(app);
    servers.push(server);

    const foreignRes = await fetch(`${baseUrl}/api/gemini/chat`, {
      method: 'POST',
      headers: { Authorization: 'Bearer foreign-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(foreignRes.status).toBe(403);
    expect(((await foreignRes.json()) as { code: string }).code).toBe('EMAIL_NOT_ALLOWED');

    const unverifiedRes = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: { Authorization: 'Bearer unverified-token' },
    });
    expect(unverifiedRes.status).toBe(403);
    expect(((await unverifiedRes.json()) as { code: string }).code).toBe('EMAIL_NOT_VERIFIED');

    // Empty allowlist must fail closed
    const emptyAllowlistApp = buildSecuredTestApp({ allowedRaw: '' });
    const startedEmpty = await startTestApp(emptyAllowlistApp);
    servers.push(startedEmpty.server);
    const emptyRes = await fetch(`${startedEmpty.baseUrl}/api/sql/projects`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(emptyRes.status).toBe(403);
    expect(((await emptyRes.json()) as { code: string }).code).toBe('ALLOWLIST_NOT_CONFIGURED');

    // Valid allowlisted + verified user succeeds
    const okRes = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(okRes.status).toBe(200);
  });

  it('rejects requests exceeding per-user limit and per-IP limit with 429 + Retry-After', async () => {
    const app = buildSecuredTestApp({ maxPerUser: 2, maxPerIp: 3 });
    const { server, baseUrl } = await startTestApp(app);
    servers.push(server);

    // Same user exceeds maxPerUser=2 (from same IP, 3rd hits user limit first)
    for (let i = 0; i < 2; i += 1) {
      const r = await fetch(`${baseUrl}/api/gemini/chat`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer valid-token',
          'X-Forwarded-For': '203.0.113.10',
        },
      });
      expect(r.status).toBe(200);
    }

    const userBlocked = await fetch(`${baseUrl}/api/gemini/chat`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'X-Forwarded-For': '203.0.113.99', // different IP, still same UID -> hits user limit
      },
    });
    expect(userBlocked.status).toBe(429);
    expect(userBlocked.headers.get('retry-after')).toBeTruthy();
    const userBody = (await userBlocked.json()) as { scope: string; code: string };
    expect(userBody.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(userBody.scope).toBe('user');

    // Second user from the original IP (203.0.113.10 already had 2 IP hits -> 3rd succeeds, 4th exceeds maxPerIp=3)
    const u2Ok = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: {
        Authorization: 'Bearer valid-token-u2',
        'X-Forwarded-For': '203.0.113.10',
      },
    });
    expect(u2Ok.status).toBe(200);

    const ipBlocked = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: {
        Authorization: 'Bearer valid-token-u2',
        'X-Forwarded-For': '203.0.113.10',
      },
    });
    expect(ipBlocked.status).toBe(429);
    expect(ipBlocked.headers.get('retry-after')).toBeTruthy();
    const ipBody = (await ipBlocked.json()) as { scope: string; code: string };
    expect(ipBody.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(ipBody.scope).toBe('ip');
  });

  it('rejects /ws/live connections without auth, with foreign email, or over rate limit', async () => {
    const allowedSet = parseAllowedEmails('allowed@firm.cz');
    const wsLimiter = new DualKeyRateLimiter({
      windowMs: 60_000,
      maxPerUser: 1,
      maxPerIp: 2,
      labelCs: 'WS test',
    });
    const deps = {
      verifyIdToken: async (token: string) => {
        if (token === 'ok') return makeDecodedToken({ uid: 'ws-u1', email: 'allowed@firm.cz', email_verified: true });
        if (token === 'foreign') return makeDecodedToken({ uid: 'ws-u2', email: 'stranger@evil.cz', email_verified: true });
        throw new Error('bad');
      },
      getAllowedEmails: () => allowedSet,
      rateLimiter: wsLimiter,
    };

    const missing = await authenticateLiveWsRequest({ token: null, ip: '198.51.100.5' }, deps);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(401);

    const foreign = await authenticateLiveWsRequest({ token: 'foreign', ip: '198.51.100.5' }, deps);
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.status).toBe(403);

    const allowed = await authenticateLiveWsRequest({ token: 'ok', ip: '198.51.100.5' }, deps);
    expect(allowed.ok).toBe(true);

    const limited = await authenticateLiveWsRequest({ token: 'ok', ip: '198.51.100.5' }, deps);
    expect(limited.ok).toBe(false);
    if (!limited.ok) expect(limited.status).toBe(429);
  });

  it('blocks untrusted Origin and hides internal error details when NODE_ENV=production', async () => {
    expect(isTrustedApiOrigin('https://evil.example', 'app.firm.cz', undefined, 'https://app.firm.cz')).toBe(false);
    expect(isTrustedApiOrigin('https://app.firm.cz', 'app.firm.cz', undefined, 'https://app.firm.cz')).toBe(true);
    expect(formatSafeServerError(new Error('SQL password leak'), true, 'Chyba databáze.')).toBe('Chyba databáze.');

    const app = buildSecuredTestApp({ isProd: true });
    const { server, baseUrl } = await startTestApp(app);
    servers.push(server);

    const evilRes = await fetch(`${baseUrl}/api/sql/projects`, {
      headers: {
        Origin: 'https://attacker.example',
        Authorization: 'Bearer valid-token',
      },
    });
    expect(evilRes.status).toBe(403);
    expect(((await evilRes.json()) as { code: string }).code).toBe('FORBIDDEN_ORIGIN');
  });
});
