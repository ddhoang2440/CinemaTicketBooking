import { z } from 'zod';
import { uuidSchema } from '../../common/validators/index.js';

export const SEAT_TYPES = ['standard', 'vip', 'couple'] as const;
export type SeatType = (typeof SEAT_TYPES)[number];

export const auditoriumSeatMapParamSchema = z.object({
  auditoriumId: uuidSchema,
});

export const seatMapQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional()
    .default('false'),
});

export type SeatMapQuery = z.infer<typeof seatMapQuerySchema>;
