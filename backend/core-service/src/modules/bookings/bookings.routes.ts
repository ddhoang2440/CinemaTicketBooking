import { Router } from 'express';
import { requireAuth } from '../../common/middleware/auth.js';
import { requireServiceAuth } from '../../common/middleware/serviceAuth.js';
import {
  cancelBooking,
  createBooking,
  getInternalBooking,
  getMyBooking,
  listMyBookings,
  lookupBooking,
  receivePaymentResult,
} from './bookings.controller.js';

export const bookingsRouter = Router();

bookingsRouter.post('/', requireAuth, createBooking);
bookingsRouter.get('/me', requireAuth, listMyBookings);
bookingsRouter.get('/lookup', requireAuth, lookupBooking);
bookingsRouter.get('/:bookingId', requireAuth, getMyBooking);
bookingsRouter.post('/:bookingId/cancel', requireAuth, cancelBooking);

export const internalBookingsRouter = Router();

internalBookingsRouter.get('/:bookingId', requireServiceAuth('booking:read'), getInternalBooking);
internalBookingsRouter.post(
  '/:bookingId/payment-result',
  requireServiceAuth('booking:payment-result'),
  receivePaymentResult,
);
