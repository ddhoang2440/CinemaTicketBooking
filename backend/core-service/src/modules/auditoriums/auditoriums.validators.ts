import { z } from 'zod';
import { uuidSchema } from '../../common/validators/index.js';

export const AUDITORIUM_FORMATS = ['2D', '3D', 'IMAX', '4DX'] as const;
export type AuditoriumFormat = (typeof AUDITORIUM_FORMATS)[number];

export const AUDITORIUM_STATUSES = ['active', 'inactive', 'maintenance'] as const;
export type AuditoriumStatus = (typeof AUDITORIUM_STATUSES)[number];

export const auditoriumIdParamSchema = z.object({
  auditoriumId: uuidSchema,
});

const supportedFormatsSchema = z
  .array(z.enum(AUDITORIUM_FORMATS))
  .min(1, 'At least one supported format is required')
  .refine((items) => new Set(items).size === items.length, {
    message: 'supportedFormats must not contain duplicates',
  });

export const createAuditoriumBodySchema = z
  .object({
    cinemaId: uuidSchema,
    name: z.string().trim().min(1, 'Auditorium name is required').max(100),
    supportedFormats: supportedFormatsSchema,
    totalSeats: z.number().int().min(0).max(2000).default(0),
    status: z.enum(AUDITORIUM_STATUSES).default('active'),
  })
  .strict();

export const updateAuditoriumBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    supportedFormats: supportedFormatsSchema.optional(),
    totalSeats: z.number().int().min(0).max(2000).optional(),
    status: z.enum(AUDITORIUM_STATUSES).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type CreateAuditoriumInput = z.infer<typeof createAuditoriumBodySchema>;
export type UpdateAuditoriumInput = z.infer<typeof updateAuditoriumBodySchema>;
