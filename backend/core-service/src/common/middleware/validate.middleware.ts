import type { Request, Response, NextFunction } from 'express';
import { type AnyZodObject, ZodError } from 'zod';
import { AppError } from '../errors/AppError.js';

export const validate = (schema: AnyZodObject) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Parse và validate body, query, params
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        // Chuyển đổi lỗi của Zod thành object details dễ đọc cho Frontend
        const errorDetails: Record<string, string> = {};
        error.errors.forEach((e) => {
          const fieldPath = e.path.join('.'); // VD: 'body.email'
          errorDetails[fieldPath] = e.message;
        });

        // Ném lỗi 422 theo đúng API-SPEC.md (Validation Error)
        return next(
          new AppError(
            422, 
            'VALIDATION_ERROR', 
            'Dữ liệu đầu vào không hợp lệ', 
            errorDetails
          )
        );
      }
      next(error);
    }
  };
};