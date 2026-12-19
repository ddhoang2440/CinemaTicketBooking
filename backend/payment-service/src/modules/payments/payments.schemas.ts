import { z } from 'zod';

/**
 * Request schemas for payment-service (OpenAPI createPayment / mockCompletePayment / webhook,
 * internal createInternalPaymentRefund).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export const idempotencyKeySchema = z.string().min(8).max(128);
export const uuidSchema = z.string().uuid();

export const createPaymentSchema = z
  .object({ bookingId: z.string().uuid(), method: z.literal('mock') })
  .strict();

export const mockCompleteSchema = z.object({ outcome: z.enum(['succeeded', 'failed']) }).strict();

export const webhookEventSchema = z
  .object({
    eventId: z.string().min(1).max(128),
    paymentId: z.string().uuid(),
    status: z.enum(['succeeded', 'failed']),
  })
  .strict();

export const refundSchema = z
  .object({
    bookingId: z.string().uuid(),
    amountVnd: z.number().int().min(0),
    reason: z.enum(['customer_cancelled', 'hold_expired_compensation']),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type WebhookEvent = z.infer<typeof webhookEventSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
