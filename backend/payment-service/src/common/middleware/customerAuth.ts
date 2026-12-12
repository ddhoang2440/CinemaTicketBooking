import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';

/**
 * Verifies the customer access token (HS256, JWT_SECRET, iss, aud, exp, not a refresh token) like
 * core-service. payment-service has no users table, so there is no active-user lookup: a suspended
 * member keeps access until the short-lived token expires; `sub` becomes customerId.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

function decodeJson(segment: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // falls through to the 401 below
  }
  throw new AppError(401, 'UNAUTHORIZED', 'Malformed JWT token.');
}

function audienceMatches(aud: unknown): boolean {
  return Array.isArray(aud) ? aud.includes(env.JWT_AUDIENCE) : aud === env.JWT_AUDIENCE;
}

export function requireCustomer(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or malformed Authorization header.');
  }
  const parts = header.slice(7).trim().split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed JWT token.');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];

  if (decodeJson(encodedHeader)['alg'] !== 'HS256') {
    throw new AppError(401, 'UNAUTHORIZED', 'Unsupported JWT algorithm.');
  }
  const expected = createHmac('sha256', env.JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const actual = Buffer.from(encodedSignature, 'base64url');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT signature.');
  }

  const payload = decodeJson(encodedPayload);
  const exp = payload['exp'];
  if (
    payload['type'] === 'refresh' ||
    payload['tokenType'] === 'refresh' ||
    payload['iss'] !== env.JWT_ISSUER ||
    !audienceMatches(payload['aud']) ||
    typeof exp !== 'number' ||
    exp <= Math.floor(Date.now() / 1000) ||
    typeof payload['sub'] !== 'string' ||
    !payload['sub']
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired JWT token.');
  }

  req.customerId = payload['sub'];
  next();
}
