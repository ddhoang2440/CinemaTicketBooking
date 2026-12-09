import type { ApiSuccessResponse } from '@cinema/shared-types';
import type { Request, Response } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import { reportQuerySchema } from './reports.schemas.js';
import { type ReportsService, reportsService } from './reports.service.js';
import type { ManagerActor } from './reports.types.js';

function extractManagerActor(req: Request): ManagerActor {
  const userId = req.auth?.type === 'user' ? req.auth.userId : req.user?.id;
  if (!userId || !req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }
  const roles = req.user.roles ?? (req.user.role ? [req.user.role] : []);
  return {
    userId,
    roles,
    cinemaId: req.user.cinemaId ?? null,
  };
}

export class ReportsController {
  constructor(private readonly service: ReportsService = reportsService) {}

  revenue = async (req: Request, res: Response<ApiSuccessResponse<unknown>>): Promise<void> => {
    const parsed = reportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report query parameters.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.getRevenueReport(parsed.data, extractManagerActor(req));
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };

  tickets = async (req: Request, res: Response<ApiSuccessResponse<unknown>>): Promise<void> => {
    const parsed = reportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report query parameters.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.getSummaryReport(parsed.data, extractManagerActor(req));
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };

  occupancy = async (req: Request, res: Response<ApiSuccessResponse<unknown>>): Promise<void> => {
    const parsed = reportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report query parameters.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.getSummaryReport(parsed.data, extractManagerActor(req));
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };
}

export const reportsController = new ReportsController();
