import { Router, type NextFunction, type Request, type Response } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import { requireAuth, requireServiceAuth } from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/validators/index.js';
import {
  confirmSeatHoldHandler,
  createSeatHoldHandler,
  getSeatHoldHandler,
  releaseSeatHoldHandler,
} from './seat-holds.controller.js';
import {
  confirmSeatHoldBodySchema,
  createSeatHoldBodySchema,
  extractValidatedIdempotencyKey,
  holdIdParamSchema,
} from './seat-holds.schemas.js';

const serviceConfirmMiddleware = requireServiceAuth('core:holds:confirm');

function requireIdempotencyKey(req: Request, _res: Response, next: NextFunction): void {
  try {
    extractValidatedIdempotencyKey(req);
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Accepts EITHER a valid service JWT with 'core:holds:confirm' scope OR an
 * authenticated member. Fails closed (401/403) on invalid or unauthorized credentials
 * and never falls back to guest headers.
 */
function requireServiceOrAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.headers.authorization === undefined) {
    void requireAuth(req, res, next);
    return;
  }

  serviceConfirmMiddleware(req, res, (serviceErr?: unknown) => {
    if (!serviceErr) {
      next();
      return;
    }

    if (serviceErr instanceof AppError && serviceErr.statusCode === 403) {
      next(serviceErr);
      return;
    }

    void requireAuth(req, res, next);
  });
}

export const seatHoldsRouter = Router();

seatHoldsRouter.post(
  '/',
  requireAuth,
  requireIdempotencyKey,
  validateBody(createSeatHoldBodySchema, 422),
  createSeatHoldHandler,
);

seatHoldsRouter.get(
  '/:holdId',
  requireAuth,
  validateParams(holdIdParamSchema, 422),
  getSeatHoldHandler,
);

seatHoldsRouter.post(
  '/:holdId/confirm',
  requireServiceOrAuth,
  validateParams(holdIdParamSchema, 422),
  validateBody(confirmSeatHoldBodySchema, 422),
  confirmSeatHoldHandler,
);

seatHoldsRouter.delete(
  '/:holdId',
  requireAuth,
  validateParams(holdIdParamSchema, 422),
  releaseSeatHoldHandler,
);
