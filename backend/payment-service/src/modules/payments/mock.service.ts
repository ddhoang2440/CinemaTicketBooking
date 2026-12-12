import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { signWebhook } from '../webhooks/webhook.signature.js';
import { verifyAndProcess } from '../webhooks/webhook.service.js';
import { coreClient } from './core.client.js';
import type { PaymentRow } from './payments.service.js';

/**
 * Mock provider shortcut: signs an event exactly like a provider would and feeds it through the
 * same verify+process path as the real webhook. Disabled in production.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */
export async function mockComplete(args: {
  customerId: string;
  paymentId: string;
  outcome: 'succeeded' | 'failed';
}) {
  if (env.NODE_ENV === 'production') throw new AppError(404, 'NOT_FOUND', 'Route not found');

  const notFound = () => new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  const payment = await getDb()<PaymentRow>('payments').where({ id: args.paymentId }).first();
  if (!payment) throw notFound();
  const booking = await coreClient.getBooking(payment.booking_id);
  if (!booking || booking.userId !== args.customerId) throw notFound();

  const rawBody = JSON.stringify({
    eventId: randomUUID(),
    paymentId: payment.id,
    status: args.outcome,
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const result = await verifyAndProcess({
    rawBody,
    timestamp,
    signature: signWebhook(timestamp, rawBody),
  });

  const bookingStatus =
    result.bookingStatus ?? (await coreClient.getBooking(payment.booking_id))?.status ?? null;
  return { paymentId: payment.id, paymentStatus: result.paymentStatus, bookingStatus };
}
