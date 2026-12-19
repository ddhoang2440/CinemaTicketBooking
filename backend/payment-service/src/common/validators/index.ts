import { z } from 'zod';
import { AppError } from '../errors/AppError.js';

export const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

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
