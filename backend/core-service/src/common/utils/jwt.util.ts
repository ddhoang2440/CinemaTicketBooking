import { createHmac, timingSafeEqual } from 'node:crypto';
import type { UserRole } from '@cinema/shared-types';
import { signServiceJwt, type InternalServiceId } from '@cinema/shared-utils';
import { env } from '../../config/env.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const VALID_ROLES = new Set<UserRole>(['customer', 'staff', 'manager', 'admin']);

export interface AccessTokenClaims {
  sub: string;
  userId: string;
  role: UserRole;
  roles: UserRole[];
  cinemaId?: string | null;
  email?: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  nbf?: number;
}

export type SignAccessTokenInput =
  | {
      userId: string;
      role: string;
      roles?: UserRole[];
      cinemaId?: string | null;
      email?: string;
      expiresInSeconds?: number;
    }
  | {
      sub: string;
      roles: UserRole[];
      role?: string;
      cinemaId?: string | null;
      email?: string;
      expiresInSeconds?: number;
    };

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value as UserRole);
}

export function signAccessToken(payload: SignAccessTokenInput): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const ttl = payload.expiresInSeconds ?? ACCESS_TOKEN_TTL_SECONDS;
  const sub = 'sub' in payload ? payload.sub : payload.userId;
  const rawRoles =
    'roles' in payload && Array.isArray(payload.roles) && payload.roles.length > 0
      ? payload.roles
      : payload.role && isValidRole(payload.role)
        ? [payload.role]
        : [];

  if (rawRoles.length === 0 || !rawRoles.every(isValidRole)) {
    throw new Error('Cannot sign access token without valid role(s)');
  }

  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const claims: AccessTokenClaims = {
    sub,
    userId: sub,
    role: rawRoles[0]!,
    roles: rawRoles,
    ...(payload.cinemaId !== undefined ? { cinemaId: payload.cinemaId } : {}),
    ...(payload.email ? { email: payload.email } : {}),
    iss: env.JWT_ISSUER,
    aud: env.JWT_AUDIENCE,
    iat: issuedAt,
    exp: issuedAt + ttl,
  };
  const body = `${header}.${encode(claims)}`;
  const signature = createHmac('sha256', env.JWT_SECRET).update(body).digest('base64url');

  return `${body}.${signature}`;
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed access token');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    throw new Error('Malformed access token');
  }

  const expectedSignature = createHmac('sha256', env.JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const actualSignature = Buffer.from(encodedSignature, 'base64url');

  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    throw new Error('Invalid access token signature');
  }

  let header: { alg?: unknown };
  let claims: Partial<AccessTokenClaims> & Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: unknown;
    };
    claims = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<AccessTokenClaims> & Record<string, unknown>;
  } catch {
    throw new Error('Malformed access token claims');
  }

  if (header.alg !== 'HS256') {
    throw new Error('Unsupported access token algorithm');
  }

  if (claims['type'] === 'refresh' || claims['tokenType'] === 'refresh') {
    throw new Error('Refresh tokens cannot authenticate API requests');
  }

  const sub =
    typeof claims.sub === 'string' && claims.sub.length > 0
      ? claims.sub
      : typeof claims.userId === 'string' && claims.userId.length > 0
        ? claims.userId
        : null;
  if (!sub) {
    throw new Error('Invalid access token subject');
  }
  if (
    typeof claims.sub === 'string' &&
    typeof claims.userId === 'string' &&
    claims.sub !== claims.userId
  ) {
    throw new Error('Conflicting access token subject claims');
  }

  const roles: UserRole[] | null =
    Array.isArray(claims.roles) && claims.roles.length > 0 && claims.roles.every(isValidRole)
      ? claims.roles
      : isValidRole(claims.role)
        ? [claims.role]
        : null;
  if (!roles) {
    throw new Error('Invalid access token roles');
  }

  const audMatches =
    claims.aud === env.JWT_AUDIENCE ||
    (Array.isArray(claims.aud) && claims.aud.includes(env.JWT_AUDIENCE));
  const now = Math.floor(Date.now() / 1000);
  if (
    (claims.cinemaId !== undefined &&
      claims.cinemaId !== null &&
      typeof claims.cinemaId !== 'string') ||
    claims.iss !== env.JWT_ISSUER ||
    !audMatches ||
    typeof claims.iat !== 'number' ||
    !Number.isInteger(claims.iat) ||
    claims.iat > now ||
    typeof claims.exp !== 'number' ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    (claims.nbf !== undefined &&
      (typeof claims.nbf !== 'number' || !Number.isFinite(claims.nbf) || claims.nbf > now))
  ) {
    throw new Error('Invalid or expired access token');
  }

  return {
    sub,
    userId: sub,
    role: roles[0]!,
    roles,
    ...(claims.cinemaId !== undefined ? { cinemaId: claims.cinemaId } : {}),
    ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
    iss: claims.iss,
    aud: env.JWT_AUDIENCE,
    iat: claims.iat,
    exp: claims.exp,
    ...(claims.nbf !== undefined ? { nbf: claims.nbf } : {}),
  };
}

export function signServiceToken(
  scope: string,
  audience: InternalServiceId = 'notification-service',
): string {
  return signServiceJwt({
    sub: 'core-service',
    aud: audience,
    scope: [scope],
    secret: env.SERVICE_JWT_SECRET,
    issuer: env.SERVICE_JWT_ISSUER,
    expiresInSeconds: 60,
  });
}
