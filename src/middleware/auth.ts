import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { authorizeUserEmail, parseAllowedEmails } from '../server/security.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export interface AuthMiddlewareDeps {
  readonly verifyIdToken?: (token: string) => Promise<DecodedIdToken>;
  readonly getAllowedEmails?: () => ReadonlySet<string>;
}

export function createRequireAuthMiddleware(deps: AuthMiddlewareDeps = {}) {
  const verifyToken = deps.verifyIdToken ?? ((token: string) => adminAuth.verifyIdToken(token));
  const getAllowedEmails =
    deps.getAllowedEmails ?? (() => parseAllowedEmails(process.env.ALLOWED_EMAILS));

  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Neautorizovaný přístup: chybí přihlašovací token.',
        code: 'UNAUTHORIZED_MISSING_TOKEN',
      });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: 'Neautorizovaný přístup: prázdný přihlašovací token.',
        code: 'UNAUTHORIZED_EMPTY_TOKEN',
      });
      return;
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await verifyToken(token);
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({
        error: 'Neautorizovaný přístup: neplatný nebo expirovaný token.',
        code: 'UNAUTHORIZED_INVALID_TOKEN',
      });
      return;
    }

    const emailCheck = authorizeUserEmail(decoded, getAllowedEmails());
    if (!emailCheck.ok) {
      res.status(emailCheck.status).json({
        error: emailCheck.error,
        code: emailCheck.code,
      });
      return;
    }

    req.user = decoded;
    next();
  };
}

export const requireAuth = createRequireAuthMiddleware();
