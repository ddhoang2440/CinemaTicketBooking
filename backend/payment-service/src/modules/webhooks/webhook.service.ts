import { AppError } from '../../common/errors/AppError.js';
import { parseInput } from '../../common/validators/index.js';
import { getDb } from '../../config/database.js';
import { coreClient, type CoreBookingStatus } from '../payments/core.client.js';
import { webhookEventSchema } from '../payments/payments.schemas.js';
import type { PaymentRow } from '../payments/payments.service.js';
import { verifyWebhook } from './webhook.signature.js';

/**
 * Webhook processing: verify signature, dedupe by event id, report to core, record compensation.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface WebhookResult {
  eventId: string;
  duplicate: boolean;
  paymentStatus: string;
  bookingStatus?: CoreBookingStatus;
}

export interface SignedEvent {
  rawBody: string;
  signature: string | undefined;
  timestamp: string | undefined;
}

/** Shared by the provider webhook route and the mock-complete shortcut. */
export async function verifyAndProcess(event: SignedEvent): Promise<WebhookResult> {
  verifyWebhook(event.rawBody, event.signature, event.timestamp);

  let json: unknown;
  try {
    json = JSON.parse(event.rawBody);
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'request: body is not valid JSON');
  }
  const { eventId, paymentId, status } = parseInput(webhookEventSchema, json);

  return getDb().transaction(async (trx): Promise<WebhookResult> => {
    const payment = await trx<PaymentRow>('payments').where({ id: paymentId }).forUpdate().first();
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');

    const seen = await trx('payment_events').where({ provider_event_id: eventId }).first();
    if (seen) return { eventId, duplicate: true, paymentStatus: payment.status };

    const record = () =>
      trx('payment_events').insert({
        provider_event_id: eventId,
        payment_id: payment.id,
        event_type: status,
      });

    // A new event for an already settled payment is recorded but changes nothing.
    if (payment.status !== 'initiated') {
      await record();
      return { eventId, duplicate: false, paymentStatus: payment.status };
    }

    // Core is called while the payment row is locked; a failure rolls everything back so the
    // provider's retry is processed normally.
    const core = await coreClient.notifyPaymentResult(payment.booking_id, {
      paymentId: payment.id,
      eventId,
      status,
      amountVnd: Number(payment.amount_vnd),
      idempotencyKey: `payment-result-${eventId}`,
    });

    await record();
    const late = status === 'succeeded' && core.bookingStatus === 'refund_pending';
    if (late) {
      await trx('refunds').insert({
        payment_id: payment.id,
        booking_id: payment.booking_id,
        amount_vnd: payment.amount_vnd,
        reason: 'hold_expired_compensation',
        status: 'refunded',
        idempotency_key: `compensation-${payment.id}`,
        processed_at: trx.fn.now(),
      });
    }
    const paymentStatus = late ? 'refunded' : status;
    await trx('payments')
      .where({ id: payment.id })
      .update({ status: paymentStatus, processed_at: trx.fn.now(), updated_at: trx.fn.now() });

    return { eventId, duplicate: false, paymentStatus, bookingStatus: core.bookingStatus };
  });
}
