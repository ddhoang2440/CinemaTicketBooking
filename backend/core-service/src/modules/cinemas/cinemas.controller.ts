import type { Request, Response } from 'express';
import type { ApiPaginatedResponse, ApiSuccessResponse } from '@cinema/shared-types';
import { parseOrThrow } from '../../common/validators/index.js';
import type { CinemaDto } from './cinemas.repository.js';
import { CinemasService } from './cinemas.service.js';
import {
  cinemaIdParamSchema,
  createCinemaBodySchema,
  listCinemasQuerySchema,
  updateCinemaBodySchema,
} from './cinemas.validators.js';

export class CinemasController {
  private readonly service: CinemasService;

  constructor(service: CinemasService = new CinemasService()) {
    this.service = service;
  }

  listCinemas = async (
    req: Request,
    res: Response<ApiPaginatedResponse<CinemaDto>>,
  ): Promise<void> => {
    const query = parseOrThrow(listCinemasQuerySchema, req.query);
    const result = await this.service.listCinemas(query);

    res.status(200).json({
      data: result.items,
      meta: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
        requestId: req.requestId,
      },
    });
  };

  getCinema = async (
    req: Request,
    res: Response<ApiSuccessResponse<CinemaDto>>,
  ): Promise<void> => {
    const { cinemaId } = parseOrThrow(cinemaIdParamSchema, req.params);
    const cinema = await this.service.getCinemaById(cinemaId);

    res.status(200).json({
      data: cinema,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  createCinema = async (
    req: Request,
    res: Response<ApiSuccessResponse<CinemaDto>>,
  ): Promise<void> => {
    const body = parseOrThrow(createCinemaBodySchema, req.body);
    const cinema = await this.service.createCinema(body);

    res.status(201).json({
      data: cinema,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  updateCinema = async (
    req: Request,
    res: Response<ApiSuccessResponse<CinemaDto>>,
  ): Promise<void> => {
    const { cinemaId } = parseOrThrow(cinemaIdParamSchema, req.params);
    const body = parseOrThrow(updateCinemaBodySchema, req.body);
    const cinema = await this.service.updateCinema(cinemaId, body);

    res.status(200).json({
      data: cinema,
      meta: {
        requestId: req.requestId,
      },
    });
  };
}
