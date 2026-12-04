import { z } from 'zod';
import { nonNegativeIntSchema, uuidSchema } from '../../common/validators/index.js';
import { SEAT_TYPES } from './pricing.types.js';

export const upsertPricesBodySchema = z
  .object({
    prices: z
      .array(
        z
          .object({
            seatType: z.enum(SEAT_TYPES),
            amountVnd: nonNegativeIntSchema,
          })
          .strict(),
      )
      .min(1)
      .max(3)
      .refine((items) => new Set(items.map((item) => item.seatType)).size === items.length, {
        message: 'Duplicate seatType entries are not allowed.',
      }),
  })
  .strict();

export const seatQuoteBodySchema = z
  .object({
    seatIds: z
      .array(uuidSchema)
      .min(1)
      .max(8)
      .superRefine((ids, ctx) => {
        const seen = new Set<string>();
        for (let index = 0; index < ids.length; index += 1) {
          const seatId = ids[index];
          if (!seatId) {
            continue;
          }
          const normalized = seatId.toLowerCase();
          if (seen.has(normalized)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index],
              message: 'Duplicate seatIds are not allowed.',
            });
            return;
          }
          seen.add(normalized);
        }
      })
      .transform((ids) => ids.map((id) => id.toLowerCase())),
  })
  .strict();
