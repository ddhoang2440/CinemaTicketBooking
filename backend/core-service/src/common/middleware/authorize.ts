import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@cinema/shared-types';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';
import type { AuthenticatedUser } from '../types/index.js';
import { assertCinemaScope, toAuthenticatedUser, verifyUserAccessToken } from './auth.js';

const VALID_ROLES = new Set<UserRole>(['customer', 'staff', 'manager', 'admin']);

export interface AccessTokenClaims {
  iss: string;
  sub: string;
  aud: string;
  iat: number;
  exp: number;
  email?: string;
  roles: UserRole[];
  cinemaId?: string | null;
}

export interface SignAccessTokenOptions {
  sub: string;
  roles: UserRole[];
  email?: string;
  cinemaId?: string | null;
  secret?: string;
  issuer?: string;
  audience?: string;
  expiresInSeconds?: number;
}

export interface VerifyAccessTokenOptions {
  secret?: string;
  expectedIssuer?: string;
  expectedAudience?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

/**
 * Signs a short-lived HS256 access token (default 15 minutes per security spec §3.1).
 * Aligned with TV1 auth contract so tokens issued by TV1's auth module are verified identically.
 */
export function signAccessToken(options: SignAccessTokenOptions): string {
  const now = Math.floor(Date.now() / 1000);
  const expiresIn = options.expiresInSeconds ?? 900;
  const secret = options.secret ?? env.JWT_SECRET;

  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: AccessTokenClaims & { userId: string; role: UserRole } = {
    iss: options.issuer ?? env.JWT_ISSUER,
    sub: options.sub,
    userId: options.sub,
    aud: options.audience ?? env.JWT_AUDIENCE,
    iat: now,
    exp: now + expiresIn,
    ...(options.email ? { email: options.email } : {}),
    roles: options.roles,
    role: options.roles[0]!,
    ...(options.cinemaId !== undefined ? { cinemaId: options.cinemaId } : {}),
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', secret).update(signingInput).digest();

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Verifies an HS256 user access token strictly checking alg, signature, iss, aud, exp, sub, and roles.
 */
export function verifyAccessToken(
  token: string,
  options: VerifyAccessTokenOptions = {},
): AccessTokenClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed access token.');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];

  let header: { alg?: unknown; typ?: unknown };
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader)) as { alg?: unknown; typ?: unknown };
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token header.');
  }

  // Strictly enforce allowlisted algorithm (rejects alg: "none" and other algorithms)
  if (header.alg !== 'HS256') {
    throw new AppError(401, 'UNAUTHORIZED', 'Unsupported access token algorithm.');
  }

  const secret = options.secret ?? env.JWT_SECRET;
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac('sha256', secret).update(signingInput).digest();

  let actualSig: Buffer;
  try {
    let base64 = encodedSignature.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }
    actualSig = Buffer.from(base64, 'base64');
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token signature.');
  }

  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token signature.');
  }

  let payload: Partial<AccessTokenClaims> & {
    userId?: unknown;
    role?: unknown;
    type?: unknown;
    tokenType?: unknown;
  };
  try {
    payload = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<AccessTokenClaims> & {
      userId?: unknown;
      role?: unknown;
      type?: unknown;
      tokenType?: unknown;
    };
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token payload.');
  }

  if (payload.type === 'refresh' || payload.tokenType === 'refresh') {
    throw new AppError(401, 'UNAUTHORIZED', 'Refresh tokens cannot authenticate API requests.');
  }

  const expectedIssuer = options.expectedIssuer ?? env.JWT_ISSUER;
  if (typeof payload.iss !== 'string' || payload.iss !== expectedIssuer) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token issuer.');
  }

  const expectedAudience = options.expectedAudience ?? env.JWT_AUDIENCE;
  if (typeof payload.aud !== 'string' || payload.aud !== expectedAudience) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token audience.');
  }

  const sub =
    typeof payload.sub === 'string' && payload.sub.length > 0
      ? payload.sub
      : typeof payload.userId === 'string' && payload.userId.length > 0
        ? payload.userId
        : null;
  if (!sub) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token subject.');
  }
  if (
    typeof payload.sub === 'string' &&
    typeof payload.userId === 'string' &&
    payload.sub !== payload.userId
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Conflicting access token subject.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= now) {
    throw new AppError(401, 'UNAUTHORIZED', 'Access token has expired.');
  }

  const roles: UserRole[] | null =
    Array.isArray(payload.roles) &&
    payload.roles.length > 0 &&
    payload.roles.every((role) => typeof role === 'string' && VALID_ROLES.has(role as UserRole))
      ? payload.roles
      : typeof payload.role === 'string' && VALID_ROLES.has(payload.role as UserRole)
        ? [payload.role as UserRole]
        : null;
  if (!roles) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token roles.');
  }

  return {
    ...(payload as AccessTokenClaims),
    sub,
    roles,
  };
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing Authorization header.');
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match || !match[1]) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authorization header must use Bearer scheme.');
  }

  return match[1].trim();
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  let token: string;
  try {
    token = extractBearerToken(req);
  } catch (err) {
    next(err);
    return;
  }

  // In DB-backed environments (production and PG17 integration tests), resolve user status,
  // roles, and cinema assignments authoritatively from core.users + core.user_roles.
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.length > 0) {
    void verifyUserAccessToken(token)
      .then((userAuth) => {
        req.auth = userAuth;
        req.user = toAuthenticatedUser(userAuth);
        next();
      })
      .catch((err: unknown) => {
        next(err);
      });
    return;
  }

  try {
    const claims = verifyAccessToken(token);
    const user: AuthenticatedUser = {
      id: claims.sub,
      role: claims.roles[0],
      roles: claims.roles,
      ...(claims.email ? { email: claims.email } : {}),
      ...(claims.cinemaId !== undefined ? { cinemaId: claims.cinemaId } : {}),
    };
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Enforces authentication and role-based access control on protected endpoints.
 */
export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const checkRoles = (): void => {
      if (!req.user) {
        next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
        return;
      }

      if (allowedRoles.length > 0) {
        const userRoles = req.user.roles ?? (req.user.role ? [req.user.role] : []);
        const hasAllowedRole = userRoles.some((role) => allowedRoles.includes(role));
        if (!hasAllowedRole) {
          next(
            new AppError(
              403,
              'FORBIDDEN',
              'You do not have permission to perform this action.',
            ),
          );
          return;
        }
      }

      next();
    };

    if (req.user) {
      checkRoles();
      return;
    }

    authenticate(req, res, (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }
      checkRoles();
    });
  };
}

/**
 * Enforces cinema-level isolation for non-admin staff/managers (prevents IDOR across cinemas).
 * Admins bypass cinema scoping.
 */
export function scopeToCinema(getCinemaId: (req: Request) => string | undefined) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      return;
    }

    const userRoles = req.user.roles ?? (req.user.role ? [req.user.role] : []);
    if (userRoles.includes('admin')) {
      next();
      return;
    }

    const targetCinemaId = getCinemaId(req);
    if (!targetCinemaId) {
      next();
      return;
    }

    if (req.auth?.type === 'user') {
      try {
        assertCinemaScope(req.auth, targetCinemaId, ['manager', 'admin']);
        next();
      } catch (err) {
        next(err);
      }
      return;
    }

    if (!req.user.cinemaId || req.user.cinemaId !== targetCinemaId) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          'You are not authorized to manage resources for this cinema.',
        ),
      );
      return;
    }

    next();
  };
}
