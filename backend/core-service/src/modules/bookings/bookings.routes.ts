import { Router } from 'express';
import { requireServiceAuth } from '../../common/middleware/serviceAuth.js';
import {
  cancelBooking,
  createBooking,
  lookupBooking,
  receivePaymentResult,
} from './bookings.controller.js';

export const bookingsRouter = Router();

bookingsRouter.post('/', createBooking);
bookingsRouter.get('/lookup', lookupBooking);
bookingsRouter.post('/:bookingId/cancel', cancelBooking);

export const internalBookingsRouter = Router();

internalBookingsRouter.post(
  '/:bookingId/payment-result',
  requireServiceAuth('booking:payment-result'),
  receivePaymentResult,
);
