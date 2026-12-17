import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../common/response.ts';
import type { IDataRepository } from '../database/repository.ts';
import type { AuthService, JwtClaims } from './auth.service.ts';

export const ADMIN_COOKIE_NAME = 'menucloud_session';

export interface AuthenticatedRequest extends Request {
  admin?: JwtClaims;
  authTransport?: 'bearer' | 'cookie';
}

function isSameOriginForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const hasCustomHeader = req.get('X-Requested-With') === 'MenuCloudClient';
  const origin = req.get('Origin');
  const forwardedHost = req.get('X-Forwarded-Host') || req.get('Host');

  if (origin && forwardedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === forwardedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return hasCustomHeader;
}

export function createRequireAdminMiddleware(authService: AuthService, repo: IDataRepository) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.get('Authorization');
      let token = '';
      let transport: 'bearer' | 'cookie' = 'bearer';

      if (authHeader !== undefined) {
        if (!authHeader.startsWith('Bearer ')) {
          throw new UnauthorizedError('Malformed Authorization header', 'MALFORMED_TOKEN');
        }
        token = authHeader.slice(7).trim();
        transport = 'bearer';
      } else if (req.cookies && typeof req.cookies[ADMIN_COOKIE_NAME] === 'string') {
        if (!isSameOriginForCookieMutation(req)) {
          throw new ForbiddenError('Cross-origin cookie mutation blocked', 'CSRF_BLOCKED');
        }
        token = req.cookies[ADMIN_COOKIE_NAME];
        transport = 'cookie';
      }

      if (!token) {
        throw new UnauthorizedError('Authentication token is required', 'MISSING_TOKEN');
      }

      const claims = authService.verifyToken(token);
      if (claims.role !== 'ADMIN') {
        throw new ForbiddenError('Administrator privileges required', 'INSUFFICIENT_ROLE');
      }

      const existingAdmin = await repo.findAdminById(claims.sub);
      if (!existingAdmin) {
        throw new UnauthorizedError('Administrator account no longer active', 'ACCOUNT_NOT_FOUND');
      }

      req.admin = claims;
      req.authTransport = transport;
      next();
    } catch (err) {
      next(err);
    }
  };
}
