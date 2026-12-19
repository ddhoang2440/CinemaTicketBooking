import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../common/validators/index.js';

export const MOVIE_STATUSES = [
  'active',
  'inactive',
  'now_showing',
  'coming_soon',
  'hidden',
] as const;
export type MovieStatus = (typeof MOVIE_STATUSES)[number];

export const AGE_RATINGS = ['P', 'C13', 'C16', 'C18'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];

export const SHOWTIME_FORMATS = ['2D', '3D', 'IMAX'] as const;
export type ShowtimeFormat = (typeof SHOWTIME_FORMATS)[number];

export const MOVIE_FORMATS = ['2D', '3D', 'IMAX', '4DX'] as const;
export type MovieFormat = (typeof MOVIE_FORMATS)[number];

export const MOVIE_SORT_FIELDS = ['releaseDate', 'title', 'createdAt', 'durationMin'] as const;
export type MovieSortField = (typeof MOVIE_SORT_FIELDS)[number];

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidCalendarDate(value: string): boolean {
  if (!dateRegex.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() + 1 === month &&
    d.getUTCDate() === day
  );
}

const calendarDateSchema = z
  .string()
  .regex(dateRegex, 'Date must be in YYYY-MM-DD format')
  .refine(isValidCalendarDate, 'Invalid calendar date');

const posterUrlSchema = z
  .string()
  .url('Poster URL must be a valid URL')
  .max(500)
  .refine(
    (url) => url.startsWith('http://') || url.startsWith('https://'),
    'Poster URL must use http or https scheme',
  );

export const movieIdParamSchema = z.object({
  movieId: uuidSchema,
});

export const listMoviesQuerySchema = paginationQuerySchema
  .extend({
    q: z.string().trim().max(120).optional(),
    status: z.enum(MOVIE_STATUSES).optional(),
    ageRating: z.enum(AGE_RATINGS).optional(),
    genre: z.string().trim().max(100).optional(),
    isHot: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    cinemaId: uuidSchema.optional(),
    date: calendarDateSchema.optional(),
    format: z.enum(SHOWTIME_FORMATS).optional(),
    timeFrom: z.string().regex(timeRegex, 'timeFrom must be in HH:MM format').optional(),
    timeTo: z.string().regex(timeRegex, 'timeTo must be in HH:MM format').optional(),
    sortBy: z.enum(MOVIE_SORT_FIELDS).default('releaseDate'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine(
    (data) => {
      if (data.timeFrom && data.timeTo) {
        return data.timeFrom <= data.timeTo;
      }
      return true;
    },
    {
      message: 'timeFrom must be earlier than or equal to timeTo',
      path: ['timeFrom'],
    },
  );

export const autocompleteMoviesQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query q is required').max(120),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

const movieFormatsSchema = z
  .array(z.enum(MOVIE_FORMATS))
  .min(1, 'At least one format is required')
  .refine((items) => new Set(items).size === items.length, {
    message: 'formats must not contain duplicates',
  });

export const createMovieBodySchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(255),
    synopsis: z.string().trim().max(5000).nullable().optional(),
    durationMin: z.number().int().min(1).max(600),
    ageRating: z.enum(AGE_RATINGS).default('P'),
    posterUrl: posterUrlSchema.nullable().optional(),
    backdropUrl: posterUrlSchema.nullable().optional(),
    genre: z.string().trim().max(150).nullable().optional(),
    director: z.string().trim().max(255).nullable().optional(),
    cast: z.string().trim().max(2000).nullable().optional(),
    trailerUrl: posterUrlSchema.nullable().optional(),
    formats: movieFormatsSchema.default(['2D']),
    isHot: z.boolean().default(false),
    releaseDate: calendarDateSchema.nullable().optional(),
    status: z.enum(MOVIE_STATUSES).default('now_showing'),
  })
  .strict();

export const updateMovieBodySchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    synopsis: z.string().trim().max(5000).nullable().optional(),
    durationMin: z.number().int().min(1).max(600).optional(),
    ageRating: z.enum(AGE_RATINGS).optional(),
    posterUrl: posterUrlSchema.nullable().optional(),
    backdropUrl: posterUrlSchema.nullable().optional(),
    genre: z.string().trim().max(150).nullable().optional(),
    director: z.string().trim().max(255).nullable().optional(),
    cast: z.string().trim().max(2000).nullable().optional(),
    trailerUrl: posterUrlSchema.nullable().optional(),
    formats: movieFormatsSchema.optional(),
    isHot: z.boolean().optional(),
    releaseDate: calendarDateSchema.nullable().optional(),
    status: z.enum(MOVIE_STATUSES).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type ListMoviesQuery = z.infer<typeof listMoviesQuerySchema>;
export type AutocompleteMoviesQuery = z.infer<typeof autocompleteMoviesQuerySchema>;
export type CreateMovieInput = z.infer<typeof createMovieBodySchema>;
export type UpdateMovieInput = z.infer<typeof updateMovieBodySchema>;
