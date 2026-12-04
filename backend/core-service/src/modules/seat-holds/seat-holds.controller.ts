import type { NextFunction, Request, Response } from 'express';
import type { ApiSuccessResponse } from '@cinema/shared-types';
import { AppError } from '../../common/errors/AppError.js';
import {
  extractValidatedIdempotencyKey,
  type ConfirmSeatHoldBody,
  type CreateSeatHoldBody,
  type HoldIdParams,
} from './seat-holds.schemas.js';
import { seatHoldsService } from './seat-holds.service.js';
import type { SeatHoldConfirmationDto, SeatHoldDto } from './seat-holds.types.js';

function requireOwnerRef(req: Request): string {
  if (!req.auth || req.auth.type !== 'user') {
    throw new AppError(401, 'UNAUTHORIZED', 'Customer authentication is required.');
  }
  return req.auth.ownerRef;
}

export async function createSeatHoldHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatHoldDto>>,
  next: NextFunction,
): Promise<void> {
  try {
    const ownerRef = requireOwnerRef(req);
    const idempotencyKey = extractValidatedIdempotencyKey(req);
    const body = req.body as CreateSeatHoldBody;

    const result = await seatHoldsService.createSeatHold({
      ownerRef,
      idempotencyKey,
      showtimeId: body.showtimeId,
      seatIds: body.seatIds,
    });

    res.status(result.created ? 201 : 200).json({
      data: result.hold,
      meta: {
        requestId: req.requestId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getSeatHoldHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatHoldDto>>,
  next: NextFunction,
): Promise<void> {
  try {
    const ownerRef = requireOwnerRef(req);
    const { holdId } = req.params as HoldIdParams;

    const hold = await seatHoldsService.getSeatHoldById(holdId, ownerRef);
    res.status(200).json({
      data: hold,
      meta: {
        requestId: req.requestId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmSeatHoldHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatHoldConfirmationDto>>,
  next: NextFunction,
): Promise<void> {
  try {
    const { holdId } = req.params as HoldIdParams;
    const { bookingId } = req.body as ConfirmSeatHoldBody;

    const isService = req.serviceClaims !== undefined;
    const ownerRef = isService ? undefined : requireOwnerRef(req);

    const confirmed = await seatHoldsService.confirmSeatHold({
      holdGroupId: holdId,
      bookingId,
      isService,
      ...(ownerRef !== undefined ? { ownerRef } : {}),
    });

    res.status(200).json({
      data: confirmed,
      meta: {
        requestId: req.requestId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function releaseSeatHoldHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const ownerRef = requireOwnerRef(req);
    const { holdId } = req.params as HoldIdParams;

    await seatHoldsService.releaseSeatHold(holdId, ownerRef);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
