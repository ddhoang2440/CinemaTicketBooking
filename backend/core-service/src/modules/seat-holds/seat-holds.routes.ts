import { Router, type NextFunction, type Request, type Response } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import { requireActorOrGuest, requireServiceAuth } from '../../common/middleware/auth.js';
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
 * Accepts EITHER a valid service JWT with 'core:holds:confirm' scope OR a valid
 * customer/guest actor. Fails closed (401/403) on invalid or unauthorized credentials
 * and never falls back to X-Guest-Session when an Authorization header is present.
 */
function requireServiceOrActorOrGuest(req: Request, res: Response, next: NextFunction): void {
  if (req.headers.authorization === undefined) {
    void requireActorOrGuest(req, res, next);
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

    void requireActorOrGuest(req, res, next);
  });
}

export const seatHoldsRouter = Router();

seatHoldsRouter.post(
  '/',
  requireActorOrGuest,
  requireIdempotencyKey,
  validateBody(createSeatHoldBodySchema, 422),
  createSeatHoldHandler,
);

seatHoldsRouter.get(
  '/:holdId',
  requireActorOrGuest,
  validateParams(holdIdParamSchema, 422),
  getSeatHoldHandler,
);

seatHoldsRouter.post(
  '/:holdId/confirm',
  requireServiceOrActorOrGuest,
  validateParams(holdIdParamSchema, 422),
  validateBody(confirmSeatHoldBodySchema, 422),
  confirmSeatHoldHandler,
);

seatHoldsRouter.delete(
  '/:holdId',
  requireActorOrGuest,
  validateParams(holdIdParamSchema, 422),
  releaseSeatHoldHandler,
);
