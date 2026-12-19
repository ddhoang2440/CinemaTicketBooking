import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { coreClient } from './core.client.js';
import type { CreatePaymentInput } from './payments.schemas.js';

/**
 * Mock payment creation and lookups.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface PaymentRow {
  id: string;
  booking_id: string;
  provider: string;
  status: string;
  amount_vnd: string;
  idempotency_key: string;
  processed_at: Date | null;
}

export function toPaymentView(row: PaymentRow) {
  return {
    paymentId: row.id,
    bookingId: row.booking_id,
    status: row.status,
    amountVnd: Number(row.amount_vnd),
    paymentUrl: `${env.WEB_ORIGIN}/booking/payment/${row.id}?bookingId=${row.booking_id}`,
  };
}

export async function createPayment(args: {
  customerId: string;
  idempotencyKey: string;
  input: CreatePaymentInput;
}): Promise<{ payment: ReturnType<typeof toPaymentView>; created: boolean }> {
  const { customerId, idempotencyKey, input } = args;
  const booking = await coreClient.getBooking(input.bookingId);
  if (!booking || booking.userId !== customerId) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  }

  const db = getDb();
  const find = () =>
    db<PaymentRow>('payments')
      .where({ booking_id: booking.id, idempotency_key: idempotencyKey })
      .first();

  const replay = await find();
  if (replay) return { payment: toPaymentView(replay), created: false };

  const paid = await db('payments')
    .where({ booking_id: booking.id })
    .whereIn('status', ['succeeded', 'refund_pending'])
    .first();
  if (paid) {
    throw new AppError(409, 'PAYMENT_ALREADY_SUCCEEDED', 'This booking is already paid');
  }
  if (booking.status !== 'pending_payment') {
    throw new AppError(409, 'BOOKING_NOT_PAYABLE', `Booking is ${booking.status}`);
  }
  if (new Date(booking.expiresAt).getTime() <= Date.now()) {
    throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired');
  }

  const [inserted] = await db('payments')
    .insert({
      booking_id: booking.id,
      amount_vnd: booking.totalVnd,
      status: 'initiated',
      provider: 'mock',
      idempotency_key: idempotencyKey,
    })
    .onConflict(['booking_id', 'idempotency_key'])
    .ignore()
    .returning<PaymentRow[]>('*');
  if (inserted) return { payment: toPaymentView(inserted), created: true };

  // A concurrent request with the same key won the insert.
  const winner = await find();
  if (!winner) throw new AppError(500, 'INTERNAL_SERVER_ERROR', 'Payment could not be created');
  return { payment: toPaymentView(winner), created: false };
}

/**
 * Payment of a booking for core-service (internal-api.yaml getInternalPaymentByBooking): the paid
 * one first, so a later stray attempt never hides it; otherwise the latest attempt.
 */
export async function getLatestByBooking(bookingId: string) {
  const row = await getDb()<PaymentRow>('payments')
    .where({ booking_id: bookingId })
    .orderByRaw(
      "CASE WHEN status IN ('succeeded', 'refund_pending', 'refunded') THEN 0 ELSE 1 END, created_at DESC",
    )
    .first();
  if (!row) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'No payment for this booking');
  return {
    id: row.id,
    bookingId: row.booking_id,
    provider: row.provider,
    status: row.status,
    amountVnd: Number(row.amount_vnd),
    processedAt: row.processed_at ? row.processed_at.toISOString() : null,
  };
}
