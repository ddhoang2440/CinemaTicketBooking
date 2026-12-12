import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../common/validators/index.js';

export const CINEMA_STATUSES = ['active', 'inactive', 'maintenance'] as const;
export type CinemaStatus = (typeof CINEMA_STATUSES)[number];

export const cinemaIdParamSchema = z.object({
  cinemaId: uuidSchema,
});

export const listCinemasQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  status: z.enum(CINEMA_STATUSES).optional(),
});

const latitudeSchema = z.number().min(-90, 'Latitude must be between -90 and 90').max(90);
const longitudeSchema = z.number().min(-180, 'Longitude must be between -180 and 180').max(180);

function validateCoordinatePair(data: { latitude?: number | null; longitude?: number | null }): boolean {
  const latProvided = data.latitude !== undefined;
  const lngProvided = data.longitude !== undefined;
  if (!latProvided && !lngProvided) return true;
  if (data.latitude === null && data.longitude === null) return true;
  return typeof data.latitude === 'number' && typeof data.longitude === 'number';
}

export const createCinemaBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Cinema name is required').max(255),
    address: z.string().trim().min(1, 'Address is required').max(500),
    city: z.string().trim().min(1, 'City is required').max(100),
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    status: z.enum(CINEMA_STATUSES).default('active'),
  })
  .strict()
  .refine(validateCoordinatePair, {
    message: 'latitude and longitude must both be valid numbers or both null',
    path: ['latitude'],
  });

export const updateCinemaBodySchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    address: z.string().trim().min(1).max(500).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    status: z.enum(CINEMA_STATUSES).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .refine(validateCoordinatePair, {
    message: 'latitude and longitude must both be valid numbers or both null',
    path: ['latitude'],
  });

export type ListCinemasQuery = z.infer<typeof listCinemasQuerySchema>;
export type CreateCinemaInput = z.infer<typeof createCinemaBodySchema>;
export type UpdateCinemaInput = z.infer<typeof updateCinemaBodySchema>;
