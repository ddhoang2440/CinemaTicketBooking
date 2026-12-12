import { z } from 'zod';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const reportQuerySchema = z
  .object({
    cinemaId: z.string().uuid('cinemaId must be a valid UUID'),
    from: z.string().regex(ISO_DATE_REGEX, 'from must be YYYY-MM-DD'),
    to: z.string().regex(ISO_DATE_REGEX, 'to must be YYYY-MM-DD'),
  })
  .refine((data) => data.from <= data.to, {
    message: 'from date must be before or equal to to date',
    path: ['from'],
  });

export type ReportQueryInput = z.infer<typeof reportQuerySchema>;
