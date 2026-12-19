import type { Request, Response } from 'express';
import { bookingAccess, holdOwnerRef } from './bookings.identity.js';
import {
  createBookingSchema,
  idempotencyKeySchema,
  lookupQuerySchema,
  parseInput,
  paymentResultSchema,
  uuidSchema,
} from './bookings.schemas.js';
import * as readService from './bookings.read.service.js';
import * as service from './bookings.service.js';

/**
 * HTTP handlers for /api/v1/bookings and /internal/bookings (Express 5 forwards async errors).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export async function createBooking(req: Request, res: Response): Promise<void> {
  const ownerRef = holdOwnerRef(req);
  const userId = req.auth?.type === 'user' ? req.auth.userId : req.user?.id;
  const idempotencyKey = parseInput(idempotencyKeySchema, req.header('idempotency-key'));
  const input = parseInput(createBookingSchema, req.body);
  const { booking, created } = await service.createBooking({
    input,
    idempotencyKey,
    ownerRef,
    userId,
  });
  res.status(created ? 201 : 200).json({ data: booking, meta: { requestId: req.requestId } });
}

export async function lookupBooking(req: Request, res: Response): Promise<void> {
  const { code } = parseInput(lookupQuerySchema, req.query);
  const booking = await service.lookupOwnedBooking(code, bookingAccess(req));
  res.status(200).json({ data: booking, meta: { requestId: req.requestId } });
}

export async function listMyBookings(req: Request, res: Response): Promise<void> {
  const bookings = await readService.listMyBookings(bookingAccess(req));
  res.status(200).json({ data: bookings, meta: { requestId: req.requestId } });
}

export async function getMyBooking(req: Request, res: Response): Promise<void> {
  const bookingId = parseInput(uuidSchema, req.params.bookingId);
  const booking = await readService.getMyBooking(bookingId, bookingAccess(req));
  res.status(200).json({ data: booking, meta: { requestId: req.requestId } });
}

export async function cancelBooking(req: Request, res: Response): Promise<void> {
  const bookingId = parseInput(uuidSchema, req.params.bookingId);
  const booking = await service.cancelBooking(bookingId, bookingAccess(req));
  res.status(200).json({ data: booking, meta: { requestId: req.requestId } });
}

export async function receivePaymentResult(req: Request, res: Response): Promise<void> {
  const bookingId = parseInput(uuidSchema, req.params.bookingId);
  const result = parseInput(paymentResultSchema, req.body);
  const booking = await service.applyPaymentResult(bookingId, result);
  res.status(200).json({ data: booking, meta: { requestId: req.requestId } });
}

export async function getInternalBooking(req: Request, res: Response): Promise<void> {
  const bookingId = parseInput(uuidSchema, req.params.bookingId);
  const booking = await service.getBookingForPayment(bookingId);
  res.status(200).json({ data: booking, meta: { requestId: req.requestId } });
}
