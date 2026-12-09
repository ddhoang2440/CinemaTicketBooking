import { z } from 'zod';

export const verifyCheckinBodySchema = z.object({
  qrCode: z.string().trim().min(1, 'qrCode is required'),
  showtimeId: z.string().uuid('showtimeId must be a valid UUID'),
});

export const checkinBodySchema = z.object({
  qrCode: z.string().trim().min(12, 'qrCode must be at least 12 characters'),
  showtimeId: z.string().uuid('showtimeId must be a valid UUID'),
});

export const showtimeIdParamSchema = z.object({
  showtimeId: z.string().uuid('showtimeId must be a valid UUID'),
});

export type VerifyCheckinInput = z.infer<typeof verifyCheckinBodySchema>;
export type CheckinInput = z.infer<typeof checkinBodySchema>;
