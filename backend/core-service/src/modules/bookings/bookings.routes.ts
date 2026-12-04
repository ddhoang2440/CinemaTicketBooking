import { Router } from 'express';
import { requireAuth } from '../../common/middleware/auth.js';
import { requireServiceAuth } from '../../common/middleware/serviceAuth.js';
import {
  cancelBooking,
  createBooking,
  lookupBooking,
  receivePaymentResult,
} from './bookings.controller.js';

export const bookingsRouter = Router();

bookingsRouter.post('/', requireAuth, createBooking);
bookingsRouter.get('/lookup', requireAuth, lookupBooking);
bookingsRouter.post('/:bookingId/cancel', requireAuth, cancelBooking);

export const internalBookingsRouter = Router();

internalBookingsRouter.post(
  '/:bookingId/payment-result',
  requireServiceAuth('booking:payment-result'),
  receivePaymentResult,
);
