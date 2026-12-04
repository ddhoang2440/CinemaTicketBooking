import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { env } from '../../config/env.js';

const WEB_ORIGIN = new URL(env.WEB_ORIGIN).origin;

function isAllowedOrigin(value: string): boolean {
  try {
    return new URL(value).origin === WEB_ORIGIN;
  } catch {
    return false;
  }
}

export function requireSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.get('origin');
  const referer = req.get('referer');
  const allowed = origin ? isAllowedOrigin(origin) : referer ? isAllowedOrigin(referer) : false;

  if (!allowed) {
    next(new AppError(403, 'CSRF_VALIDATION_FAILED', 'Yêu cầu không cùng nguồn'));
    return;
  }

  next();
}
