import { createHmac, timingSafeEqual } from 'node:crypto';
import { signServiceJwt, type InternalServiceId } from '@cinema/shared-utils';
import { env } from '../../config/env.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export interface AccessTokenClaims {
  userId: string;
  role: string;
  cinemaId?: string | null;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function signAccessToken(payload: { userId: string; role: string }): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const claims: AccessTokenClaims = {
    ...payload,
    iss: env.JWT_ISSUER,
    aud: env.JWT_AUDIENCE,
    iat: issuedAt,
    exp: issuedAt + ACCESS_TOKEN_TTL_SECONDS,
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
  let claims: Partial<AccessTokenClaims>;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: unknown;
    };
    claims = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<AccessTokenClaims>;
  } catch {
    throw new Error('Malformed access token claims');
  }

  if (header.alg !== 'HS256') {
    throw new Error('Unsupported access token algorithm');
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    typeof claims.userId !== 'string' ||
    typeof claims.role !== 'string' ||
    (claims.cinemaId !== undefined &&
      claims.cinemaId !== null &&
      typeof claims.cinemaId !== 'string') ||
    claims.iss !== env.JWT_ISSUER ||
    claims.aud !== env.JWT_AUDIENCE ||
    typeof claims.iat !== 'number' ||
    !Number.isInteger(claims.iat) ||
    claims.iat > now ||
    typeof claims.exp !== 'number' ||
    claims.exp <= now ||
    claims.exp - claims.iat !== ACCESS_TOKEN_TTL_SECONDS
  ) {
    throw new Error('Invalid or expired access token');
  }

  return claims as AccessTokenClaims;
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
