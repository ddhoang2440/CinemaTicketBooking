import type { Request, Response } from 'express';
import { parseInput } from '../../common/validators/index.js';
import { refundPayment } from '../refunds/refunds.service.js';
import { verifyAndProcess } from '../webhooks/webhook.service.js';
import { mockComplete } from './mock.service.js';
import {
  createPaymentSchema,
  idempotencyKeySchema,
  mockCompleteSchema,
  refundSchema,
  uuidSchema,
} from './payments.schemas.js';
import { createPayment, getLatestByBooking } from './payments.service.js';

/**
 * HTTP handlers for /api/v1/payments and /internal/payments (Express 5 forwards async errors).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

const meta = (req: Request) => ({ requestId: req.requestId });

export async function postPayment(req: Request, res: Response): Promise<void> {
  const idempotencyKey = parseInput(idempotencyKeySchema, req.header('idempotency-key'));
  const input = parseInput(createPaymentSchema, req.body);
  const { payment, created } = await createPayment({
    customerId: req.customerId as string,
    idempotencyKey,
    input,
  });
  res.status(created ? 201 : 200).json({ data: payment, meta: meta(req) });
}

export async function postMockComplete(req: Request, res: Response): Promise<void> {
  const paymentId = parseInput(uuidSchema, req.params.paymentId);
  const { outcome } = parseInput(mockCompleteSchema, req.body);
  const data = await mockComplete({ customerId: req.customerId as string, paymentId, outcome });
  res.status(200).json({ data, meta: meta(req) });
}

/** Expects the raw body (express.raw), because the signature covers the exact bytes. */
export async function postWebhook(req: Request, res: Response): Promise<void> {
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const data = await verifyAndProcess({
    rawBody,
    signature: req.header('x-payment-signature'),
    timestamp: req.header('x-payment-timestamp'),
  });
  res.status(200).json({ data, meta: meta(req) });
}

export async function postRefund(req: Request, res: Response): Promise<void> {
  const paymentId = parseInput(uuidSchema, req.params.paymentId);
  const input = parseInput(refundSchema, req.body);
  res.status(200).json({ data: await refundPayment(paymentId, input), meta: meta(req) });
}

export async function getPaymentByBooking(req: Request, res: Response): Promise<void> {
  const bookingId = parseInput(uuidSchema, req.params.bookingId);
  res.status(200).json({ data: await getLatestByBooking(bookingId), meta: meta(req) });
}
