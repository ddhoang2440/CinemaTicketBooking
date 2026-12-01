import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getDb } from '../../config/database.js';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken, type AccessTokenClaims } from '../utils/jwt.util.js';
import type { RoleCode } from '../types/index.js';

const ROLE_CODES: readonly RoleCode[] = ['customer', 'staff', 'manager', 'admin'];

function isRoleCode(value: string): value is RoleCode {
  return ROLE_CODES.some((role) => role === value);
}

function unauthorized(): AppError {
  return new AppError(401, 'UNAUTHORIZED', 'A valid access token is required');
}

function roleAssignments(userId: string) {
  return getDb()('user_roles')
    .join('roles', 'user_roles.role_id', 'roles.id')
    .where('user_roles.user_id', userId);
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const [scheme, token, ...extra] = (req.headers.authorization ?? '').trim().split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || !token || extra.length > 0) {
    next(unauthorized());
    return;
  }

  let claims: AccessTokenClaims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    next(unauthorized());
    return;
  }

  if (!isRoleCode(claims.role)) {
    next(unauthorized());
    return;
  }

  req.user = {
    id: claims.userId,
    role: claims.role,
    cinemaId: claims.cinemaId,
  };
  next();
}

export function requireRoles(...allowedRoles: RoleCode[]): RequestHandler {
  if (allowedRoles.length === 0) {
    throw new Error('requireRoles must be configured with at least one role');
  }

  return async (req, _res, next): Promise<void> => {
    if (!req.user) {
      next(unauthorized());
      return;
    }

    const assignment = await roleAssignments(req.user.id)
      .whereIn('roles.code', allowedRoles)
      .first();
    if (!assignment) {
      next(new AppError(403, 'FORBIDDEN', 'Your account does not have the required role'));
      return;
    }

    next();
  };
}

export function requireCinemaScope(
  getCinemaId: (req: Request) => string | undefined,
): RequestHandler {
  return async (req, _res, next): Promise<void> => {
    if (!req.user) {
      next(unauthorized());
      return;
    }

    const cinemaId = getCinemaId(req);
    if (!cinemaId) {
      next(new AppError(400, 'CINEMA_SCOPE_REQUIRED', 'A cinema ID is required'));
      return;
    }

    const globalAdmin = await roleAssignments(req.user.id)
      .where('roles.code', 'admin')
      .whereNull('user_roles.cinema_id')
      .first();
    if (globalAdmin) {
      next();
      return;
    }

    const scopedAssignment = await roleAssignments(req.user.id)
      .whereIn('roles.code', ['admin', 'manager', 'staff'])
      .where('user_roles.cinema_id', cinemaId)
      .first();
    if (!scopedAssignment) {
      next(new AppError(403, 'FORBIDDEN', 'Your account cannot access this cinema'));
      return;
    }

    next();
  };
}
