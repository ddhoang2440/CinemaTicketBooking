import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/AppError.js';

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const uuidParamSchema = z.object({
  id: uuidSchema,
});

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
export const isoDateTimeSchema = z.string().datetime({ offset: true });

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) {
      return false;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Invalid calendar date');

export const nonNegativeIntSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export function uuidParam<Name extends string>(name: Name) {
  return z.object({
    [name]: uuidSchema,
  } as Record<Name, typeof uuidSchema>);
}

function formatValidationError(
  error: z.ZodError,
  statusCode: 400 | 422,
): AppError {
  return new AppError(statusCode, 'VALIDATION_ERROR', 'Validation failed.', {
    issues: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    })),
  });
}

export function validateBody<T extends z.ZodTypeAny>(
  schema: T,
  statusCode: 400 | 422 = 422,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(formatValidationError(parsed.error, statusCode));
      return;
    }
    req.body = parsed.data;
    res.locals['validatedBody'] = parsed.data;
    next();
  };
}

export function validateParams<T extends z.ZodTypeAny>(
  schema: T,
  statusCode: 400 | 422 = 422,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(formatValidationError(parsed.error, statusCode));
      return;
    }
    if (typeof parsed.data === 'object' && parsed.data !== null) {
      Object.assign(req.params, parsed.data);
    }
    res.locals['validatedParams'] = parsed.data;
    next();
  };
}

/**
 * Validates req.query without reassigning req.query (which is a read-only getter in Express 5).
 * Read parsed params via getValidatedQuery(res).
 */
export function validateQuery<T extends z.ZodTypeAny>(
  schema: T,
  statusCode: 400 | 422 = 422,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(formatValidationError(parsed.error, statusCode));
      return;
    }
    res.locals['validatedQuery'] = parsed.data;
    next();
  };
}

export function getValidatedQuery<T>(res: Response): T {
  return res.locals['validatedQuery'] as T;
}
