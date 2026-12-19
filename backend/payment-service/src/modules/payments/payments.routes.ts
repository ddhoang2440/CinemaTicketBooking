import { Router } from 'express';
import { requireCustomer } from '../../common/middleware/customerAuth.js';
import { requireServiceAuth } from '../../common/middleware/serviceAuth.js';
import {
  getPaymentByBooking,
  postMockComplete,
  postPayment,
  postRefund,
} from './payments.controller.js';

/**
 * Routes for /api/v1/payments (the webhook is mounted in app.ts with a raw body parser) and
 * /internal/payments.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export const paymentsRouter = Router();

paymentsRouter.post('/', requireCustomer, postPayment);
paymentsRouter.post('/:paymentId/mock-complete', requireCustomer, postMockComplete);

export const internalPaymentsRouter = Router();

internalPaymentsRouter.post('/:paymentId/refund', requireServiceAuth('payment:refund'), postRefund);
internalPaymentsRouter.get(
  '/by-booking/:bookingId',
  requireServiceAuth('payment:read'),
  getPaymentByBooking,
);
