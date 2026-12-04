import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorResponse } from '@cinema/shared-types';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError.js';
import { logger } from '../utils/logger.js';

function isErrorRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response<ApiErrorResponse>,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      meta: {
        requestId: req.requestId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const flattened = err.flatten();
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request input.',
        details: {
          fieldErrors: flattened.fieldErrors,
          formErrors: flattened.formErrors,
        },
      },
      meta: {
        requestId: req.requestId,
      },
    });
    return;
  }

  if (
    isErrorRecord(err) &&
    (err['type'] === 'entity.too.large' || err['status'] === 413 || err['statusCode'] === 413)
  ) {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds size limit.',
      },
      meta: {
        requestId: req.requestId,
      },
    });
    return;
  }

  if (
    (err instanceof SyntaxError && 'body' in err) ||
    (isErrorRecord(err) && err['type'] === 'entity.parse.failed')
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
      },
      meta: {
        requestId: req.requestId,
      },
    });
    return;
  }

  logger.error('Unhandled request error', {
    requestId: req.requestId,
    error: err instanceof Error ? err.message : String(err),
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    },
    meta: {
      requestId: req.requestId,
    },
  });
}
