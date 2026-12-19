import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import type { PaymentRow } from '../payments/payments.service.js';
import type { RefundInput } from '../payments/payments.schemas.js';

/**
 * Instant mock refund, full amount only, idempotent by idempotency key.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

interface RefundRow {
  id: string;
  payment_id: string;
  status: string;
}

export async function refundPayment(
  paymentId: string,
  input: RefundInput,
): Promise<{ refundId: string; status: 'refunded' }> {
  return getDb().transaction(async (trx) => {
    const payment = await trx<PaymentRow>('payments').where({ id: paymentId }).forUpdate().first();
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');

    const existing = await trx('refunds')
      .where({ idempotency_key: input.idempotencyKey })
      .first<RefundRow | undefined>();
    if (existing) {
      if (existing.payment_id !== paymentId) {
        throw new AppError(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key belongs to another refund',
        );
      }
      return { refundId: existing.id, status: 'refunded' };
    }

    if (payment.booking_id !== input.bookingId) {
      throw new AppError(409, 'BOOKING_MISMATCH', 'Payment does not belong to this booking');
    }
    if (payment.status !== 'succeeded') {
      throw new AppError(409, 'PAYMENT_NOT_REFUNDABLE', `Payment is ${payment.status}`);
    }
    if (input.amountVnd !== Number(payment.amount_vnd)) {
      throw new AppError(409, 'REFUND_AMOUNT_MISMATCH', 'Only a full refund is supported');
    }

    const [refund] = await trx('refunds')
      .insert({
        payment_id: paymentId,
        booking_id: input.bookingId,
        amount_vnd: input.amountVnd,
        reason: input.reason,
        status: 'refunded',
        idempotency_key: input.idempotencyKey,
        processed_at: trx.fn.now(),
      })
      .returning<{ id: string }[]>('id');
    await trx('payments')
      .where({ id: paymentId })
      .update({ status: 'refunded', updated_at: trx.fn.now() });
    return { refundId: (refund as { id: string }).id, status: 'refunded' };
  });
}
