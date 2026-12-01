import type { Request, Response } from 'express';
import type { ApiSuccessResponse } from '@cinema/shared-types';
import { SeatsService } from './seats.service.js';
import type { SeatStateDto } from './seats.types.js';

const seatsService = new SeatsService();

export async function getShowtimeSeatsHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatStateDto[]>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const seats = await seatsService.getShowtimeSeats(showtimeId);
  res.status(200).json({
    data: seats,
    meta: {
      requestId: req.requestId,
    },
  });
}
