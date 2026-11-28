import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { GUEST_VIEWER, type ViewerContext } from '../application/viewer';
import { RoleEnum } from '../domain/enums';
import { AppError, forbidden, unauthorized } from '../domain/errors';
import type { Container } from '../container';
import './types';

/**
 * Roles that satisfy a requirement. The use-case diagram generalises
 * JOURNALIST -> READER -> GUEST; ADMIN is a separate, all-powerful actor.
 */
const SATISFIES: Record<RoleEnum, RoleEnum[]> = {
  [RoleEnum.GUEST]: [RoleEnum.GUEST, RoleEnum.READER, RoleEnum.JOURNALIST, RoleEnum.ADMIN],
  [RoleEnum.READER]: [RoleEnum.READER, RoleEnum.JOURNALIST, RoleEnum.ADMIN],
  [RoleEnum.JOURNALIST]: [RoleEnum.JOURNALIST],
  [RoleEnum.ADMIN]: [RoleEnum.ADMIN],
};

export interface AuthMiddlewares {
  optionalAuth: RequestHandler;
  requireAuth: RequestHandler;
  requireRole: (...roles: RoleEnum[]) => RequestHandler;
}

export function createAuthMiddlewares(c: Container): AuthMiddlewares {
  const bearer = (req: Request): string | null => {
    const h = req.headers.authorization;
    return h && /^Bearer\s+/i.test(h) ? h.replace(/^Bearer\s+/i, '').trim() : null;
  };

  const attach = (req: Request, token: string): void => {
    req.user = c.authService.authenticate(token);
    req.viewer = c.subscriptionService.resolveViewer(req.user);
  };

  /** Token is optional: guests pass; a banned account is rejected with 403 even on public routes. */
  const optionalAuth: RequestHandler = (req, _res, next) => {
    req.viewer = GUEST_VIEWER;
    const token = bearer(req);
    if (!token) return next();
    try {
      attach(req, token);
    } catch (e) {
      if (e instanceof AppError && e.status === 403) return next(e);
      req.user = undefined;
      req.viewer = GUEST_VIEWER; // invalid / expired token -> treat as guest
    }
    next();
  };

  const requireAuth: RequestHandler = (req, _res, next) => {
    const token = bearer(req);
    if (!token) return next(unauthorized());
    try {
      attach(req, token);
      next();
    } catch (e) {
      next(e);
    }
  };

  const requireRole =
    (...roles: RoleEnum[]): RequestHandler =>
    (req: Request, res: Response, next: NextFunction) => {
      requireAuth(req, res, (err?: unknown) => {
        if (err) return next(err);
        const role = req.user!.role;
        const allowed = roles.some((r) => SATISFIES[r].includes(role));
        next(allowed ? undefined : forbidden(`Requires role: ${roles.join(' or ')}`));
      });
    };

  return { optionalAuth, requireAuth, requireRole };
}

export const viewerOf = (req: Request): ViewerContext => req.viewer ?? GUEST_VIEWER;
