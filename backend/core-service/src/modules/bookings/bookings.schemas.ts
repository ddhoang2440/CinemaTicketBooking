import { z } from 'zod';
import { AppError } from '../../common/errors/AppError.js';

/**
 * Request schemas for the bookings module (OpenAPI createBooking / notifyBookingPaymentResult).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export const createBookingSchema = z
  .object({
    holdGroupId: z.string().uuid(),
    contact: z
      .object({
        fullName: z.string().min(1).max(120),
        email: z.string().email().max(255),
        phone: z.string().max(20).optional(),
      })
      .strict(),
    concessions: z
      .array(
        z
          .object({
            concessionId: z.string().uuid(),
            quantity: z.number().int().min(1).max(20),
          })
          .strict(),
      )
      .default([])
      .refine((items) => new Set(items.map((i) => i.concessionId)).size === items.length, {
        message: 'concessionId must be unique',
      }),
  })
  .strict();

export const idempotencyKeySchema = z.string().min(8).max(128);

export const lookupQuerySchema = z.object({ code: z.string().min(1).max(32) });

export const paymentResultSchema = z
  .object({
    paymentId: z.string().uuid(),
    eventId: z.string().min(1),
    status: z.enum(['succeeded', 'failed']),
    amountVnd: z.number().int().min(0),
    idempotencyKey: z.string().min(8),
  })
  .strict();

export const uuidSchema = z.string().uuid();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type PaymentResultInput = z.infer<typeof paymentResultSchema>;

/** Parses untrusted input, mapping zod failures to a 400 VALIDATION_ERROR. */
export function parseInput<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.join('.') || 'request';
    throw new AppError(400, 'VALIDATION_ERROR', `${where}: ${issue?.message ?? 'invalid'}`);
  }
  return result.data;
}
