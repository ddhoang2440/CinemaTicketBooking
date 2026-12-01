import type { Request, Response } from 'express';
import type { ApiPaginatedResponse, ApiSuccessResponse } from '@cinema/shared-types';
import { getValidatedQuery } from '../../common/validators/index.js';
import { ShowtimesService } from './showtimes.service.js';
import type {
  CreateShowtimeInput,
  ListShowtimesQuery,
  ShowtimeDto,
  ShowtimeState,
  UpdateShowtimeInput,
} from './showtimes.types.js';

const showtimesService = new ShowtimesService();

export async function listShowtimesHandler(
  req: Request,
  res: Response<ApiPaginatedResponse<ShowtimeDto>>,
): Promise<void> {
  const query = getValidatedQuery<ListShowtimesQuery>(res);
  const result = await showtimesService.listShowtimes(query);
  res.status(200).json({
    data: result.items,
    meta: {
      ...result.pagination,
      requestId: req.requestId,
    },
  });
}

export async function createShowtimeHandler(
  req: Request,
  res: Response<ApiSuccessResponse<ShowtimeDto>>,
): Promise<void> {
  const body = req.body as CreateShowtimeInput;
  const created = await showtimesService.createShowtime(body, req.auth);
  res.status(201).json({
    data: created,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function getShowtimeByIdHandler(
  req: Request,
  res: Response<ApiSuccessResponse<ShowtimeDto>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const showtime = await showtimesService.getShowtimeById(showtimeId);
  res.status(200).json({
    data: showtime,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function updateShowtimeHandler(
  req: Request,
  res: Response<ApiSuccessResponse<ShowtimeDto>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const body = req.body as UpdateShowtimeInput;
  const updated = await showtimesService.updateShowtime(showtimeId, body, req.auth);
  res.status(200).json({
    data: updated,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function updateShowtimeStateHandler(
  req: Request,
  res: Response<ApiSuccessResponse<ShowtimeDto>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const { state } = req.body as { state: ShowtimeState };
  const updated = await showtimesService.transitionShowtimeState(showtimeId, state, req.auth);
  res.status(200).json({
    data: updated,
    meta: {
      requestId: req.requestId,
    },
  });
}

export async function cancelShowtimeHandler(
  req: Request,
  res: Response<ApiSuccessResponse<ShowtimeDto>>,
): Promise<void> {
  const showtimeId = String(req.params['showtimeId']);
  const updated = await showtimesService.cancelShowtime(showtimeId, req.auth);
  res.status(200).json({
    data: updated,
    meta: {
      requestId: req.requestId,
    },
  });
}
