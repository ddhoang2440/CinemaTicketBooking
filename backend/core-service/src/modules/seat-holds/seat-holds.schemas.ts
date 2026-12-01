import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/AppError.js';
import { uuidParam, uuidSchema } from '../../common/validators/index.js';
import { env } from '../../config/env.js';

export const IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

export const idempotencyKeySchema = z
  .string({
    required_error: 'Idempotency-Key header is required.',
    invalid_type_error: 'Idempotency-Key header must be a string.',
  })
  .trim()
  .min(
    IDEMPOTENCY_KEY_MIN_LENGTH,
    `Idempotency-Key must be between ${IDEMPOTENCY_KEY_MIN_LENGTH} and ${IDEMPOTENCY_KEY_MAX_LENGTH} characters.`,
  )
  .max(
    IDEMPOTENCY_KEY_MAX_LENGTH,
    `Idempotency-Key must be between ${IDEMPOTENCY_KEY_MIN_LENGTH} and ${IDEMPOTENCY_KEY_MAX_LENGTH} characters.`,
  );

export const createSeatHoldBodySchema = z
  .object({
    showtimeId: uuidSchema,
    seatIds: z
      .array(uuidSchema)
      .min(1, 'At least 1 seatId is required.')
      .max(env.MAX_BOOKING_SEATS, `Cannot hold more than ${env.MAX_BOOKING_SEATS} seats per hold.`),
  })
  .strict()
  .superRefine((val, ctx) => {
    const seen = new Set<string>();
    for (let index = 0; index < val.seatIds.length; index += 1) {
      const seatId = val.seatIds[index];
      if (!seatId) {
        continue;
      }
      const normalized = seatId.toLowerCase();
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['seatIds', index],
          message: 'Duplicate seatIds are not allowed.',
        });
        return;
      }
      seen.add(normalized);
    }
  });

export const holdIdParamSchema = uuidParam('holdId');

export const confirmSeatHoldBodySchema = z
  .object({
    bookingId: uuidSchema,
  })
  .strict();

export type CreateSeatHoldBody = z.infer<typeof createSeatHoldBodySchema>;
export type HoldIdParams = z.infer<typeof holdIdParamSchema>;
export type ConfirmSeatHoldBody = z.infer<typeof confirmSeatHoldBodySchema>;

function hasDuplicateIdempotencyKeyHeader(req: Request): boolean {
  if (Array.isArray(req.headers['idempotency-key'])) {
    return true;
  }

  const distinctValues = req.headersDistinct?.['idempotency-key'];
  if (Array.isArray(distinctValues) && distinctValues.length > 1) {
    return true;
  }

  if (Array.isArray(req.rawHeaders)) {
    let headerCount = 0;
    for (let index = 0; index < req.rawHeaders.length; index += 2) {
      const headerName = req.rawHeaders[index];
      if (typeof headerName === 'string' && headerName.toLowerCase() === 'idempotency-key') {
        headerCount += 1;
        if (headerCount > 1) {
          return true;
        }
      }
    }
  }

  return false;
}

export function extractValidatedIdempotencyKey(req: Request): string {
  if (hasDuplicateIdempotencyKeyHeader(req)) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Validation failed.', {
      issues: [
        {
          path: 'Idempotency-Key',
          message: 'Duplicate Idempotency-Key headers are not allowed.',
          code: 'custom',
        },
      ],
    });
  }

  const rawHeader = req.headers['idempotency-key'];
  const parsed = idempotencyKeySchema.safeParse(rawHeader);
  if (!parsed.success) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Validation failed.', {
      issues: parsed.error.issues.map((issue) => ({
        path: 'Idempotency-Key',
        message: issue.message,
        code: issue.code,
      })),
    });
  }

  return parsed.data;
}
