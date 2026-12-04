import { Router } from 'express';
import { requireAuth, requireRoles } from '../../common/middleware/auth.js';
import { uuidParam, validateBody, validateParams } from '../../common/validators/index.js';
import {
  calculateSeatQuoteHandler,
  getShowtimePricesHandler,
  upsertShowtimePricesHandler,
} from './pricing.controller.js';
import { seatQuoteBodySchema, upsertPricesBodySchema } from './pricing.validators.js';

export const pricingRouter = Router();

pricingRouter.get(
  '/:showtimeId/prices',
  validateParams(uuidParam('showtimeId')),
  getShowtimePricesHandler,
);

pricingRouter.put(
  '/:showtimeId/prices',
  requireAuth,
  requireRoles('manager', 'admin'),
  validateParams(uuidParam('showtimeId')),
  validateBody(upsertPricesBodySchema),
  upsertShowtimePricesHandler,
);

pricingRouter.post(
  '/:showtimeId/quote',
  validateParams(uuidParam('showtimeId')),
  validateBody(seatQuoteBodySchema),
  calculateSeatQuoteHandler,
);
