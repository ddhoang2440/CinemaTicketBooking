import { z } from 'zod';
import { AppError } from '../errors/AppError.js';

export const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function parseOrThrow<TOutput>(
  schema: z.ZodType<TOutput, z.ZodTypeDef, unknown>,
  input: unknown,
): TOutput {
  const result = schema.safeParse(input);
  if (!result.success) {
    const flattened = result.error.flatten();
    throw new AppError(422, 'VALIDATION_ERROR', 'Invalid request input.', {
      fieldErrors: flattened.fieldErrors,
      formErrors: flattened.formErrors,
    });
  }
  return result.data;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}
