import type { ApiSuccessResponse } from '@cinema/shared-types';
import type { Request, Response } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import {
  checkinBodySchema,
  showtimeIdParamSchema,
  verifyCheckinBodySchema,
} from './checkins.schemas.js';
import { type CheckinsService, checkinsService } from './checkins.service.js';
import type { StaffActor } from './checkins.types.js';

function extractActor(req: Request): StaffActor {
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

export class CheckinsController {
  constructor(private readonly service: CheckinsService = checkinsService) {}

  verify = async (req: Request, res: Response<ApiSuccessResponse<unknown>>): Promise<void> => {
    const parsed = verifyCheckinBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid verify check-in payload.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.verifyCheckin(parsed.data, extractActor(req));
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };

  checkin = async (req: Request, res: Response<ApiSuccessResponse<unknown>>): Promise<void> => {
    const parsed = checkinBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid check-in payload.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.checkinTicket(parsed.data, extractActor(req));
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };

  listAttendees = async (
    req: Request,
    res: Response<ApiSuccessResponse<unknown>>,
  ): Promise<void> => {
    const parsed = showtimeIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid showtimeId parameter.', {
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const result = await this.service.listShowtimeAttendees(
      parsed.data.showtimeId,
      extractActor(req),
    );
    res.status(200).json({
      data: result,
      meta: { requestId: req.requestId },
    });
  };
}

export const checkinsController = new CheckinsController();
