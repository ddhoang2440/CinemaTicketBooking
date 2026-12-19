import type { NextFunction, Request, Response } from 'express';
import { verifyServiceJwt } from '@cinema/shared-utils';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';

/**
 * Verifies the service JWT (D-13) addressed to payment-service and carrying `requiredScope`.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */
export function requireServiceAuth(requiredScope: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or malformed Authorization header');
    }
    const token = header.slice(7).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Bearer token is empty');
    }

    try {
      verifyServiceJwt({
        token,
        secret: env.SERVICE_JWT_SECRET,
        expectedIssuer: env.SERVICE_JWT_ISSUER,
        expectedAudience: 'payment-service',
        requiredScope,
      });
      next();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid service token';
      if (message.includes('Missing required scope')) {
        throw new AppError(403, 'FORBIDDEN', message);
      }
      throw new AppError(401, 'UNAUTHORIZED', message);
    }
  };
}
