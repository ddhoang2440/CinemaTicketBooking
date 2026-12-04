import type { Request, Response } from 'express';
import type { ApiSuccessResponse } from '@cinema/shared-types';
import { parseOrThrow } from '../../common/validators/index.js';
import type { SeatMapItemDto } from './seats.repository.js';
import { SeatsService } from './seats.service.js';
import type { SeatStateDto } from './seats.types.js';
import { auditoriumSeatMapParamSchema, seatMapQuerySchema } from './seats.validators.js';

export class SeatsController {
  private readonly service: SeatsService;

  constructor(service: SeatsService = new SeatsService()) {
    this.service = service;
  }

  getSeatMap = async (
    req: Request,
    res: Response<ApiSuccessResponse<SeatMapItemDto[]>>,
  ): Promise<void> => {
    const { auditoriumId } = parseOrThrow(auditoriumSeatMapParamSchema, req.params);
    const { activeOnly } = parseOrThrow(seatMapQuerySchema, req.query);
    const seats = await this.service.getSeatMapByAuditoriumId(auditoriumId, { activeOnly });

    res.status(200).json({
      data: seats,
      meta: {
        requestId: req.requestId,
      },
    });
  };
}

const defaultSeatsService = new SeatsService();

export async function getShowtimeSeatsHandler(
  req: Request,
  res: Response<ApiSuccessResponse<SeatStateDto[]>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const seats = await defaultSeatsService.getShowtimeSeats(showtimeId);
  res.status(200).json({
    data: seats,
    meta: {
      requestId: req.requestId,
    },
  });
}
