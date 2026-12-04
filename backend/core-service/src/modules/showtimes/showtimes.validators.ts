import { z } from 'zod';
import { isoDateSchema, isoDateTimeSchema, uuidSchema } from '../../common/validators/index.js';
import { SHOWTIME_FORMATS, SHOWTIME_STATES, SUBTITLE_TYPES } from './showtimes.types.js';

export const listShowtimesQuerySchema = z.object({
  movieId: uuidSchema.optional(),
  cinemaId: uuidSchema.optional(),
  auditoriumId: uuidSchema.optional(),
  date: isoDateSchema.optional(),
  format: z.enum(SHOWTIME_FORMATS).optional(),
  state: z.enum(SHOWTIME_STATES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createShowtimeBodySchema = z
  .object({
    movieId: uuidSchema,
    cinemaId: uuidSchema.optional(),
    auditoriumId: uuidSchema,
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema.optional(),
    format: z.enum(SHOWTIME_FORMATS),
    subtitleType: z.enum(SUBTITLE_TYPES).optional(),
    state: z.enum(['draft', 'on_sale']).optional(),
  })
  .strict();

export const updateShowtimeBodySchema = z
  .object({
    startsAt: isoDateTimeSchema.optional(),
    endsAt: isoDateTimeSchema.optional(),
    format: z.enum(SHOWTIME_FORMATS).optional(),
    subtitleType: z.enum(SUBTITLE_TYPES).optional(),
    state: z.enum(SHOWTIME_STATES).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.startsAt !== undefined ||
      data.endsAt !== undefined ||
      data.format !== undefined ||
      data.subtitleType !== undefined ||
      data.state !== undefined,
    {
      message:
        'At least one updatable field (startsAt, endsAt, format, subtitleType, state) must be provided.',
    },
  );

export const updateShowtimeStateBodySchema = z
  .object({
    state: z.enum(SHOWTIME_STATES),
  })
  .strict();

export const cancelShowtimeBodySchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z
    .object({
      reason: z.string().trim().min(1).max(500).optional(),
    })
    .strict(),
);
