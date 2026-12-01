import type { Request, Response } from 'express';
import type { ApiSuccessResponse } from '@cinema/shared-types';
import { parseOrThrow } from '../../common/validators/index.js';
import { cinemaIdParamSchema } from '../cinemas/cinemas.validators.js';
import type { AuditoriumDto } from './auditoriums.repository.js';
import { AuditoriumsService } from './auditoriums.service.js';
import {
  auditoriumIdParamSchema,
  createAuditoriumBodySchema,
  updateAuditoriumBodySchema,
} from './auditoriums.validators.js';

export class AuditoriumsController {
  private readonly service: AuditoriumsService;

  constructor(service: AuditoriumsService = new AuditoriumsService()) {
    this.service = service;
  }

  listByCinema = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuditoriumDto[]>>,
  ): Promise<void> => {
    const { cinemaId } = parseOrThrow(cinemaIdParamSchema, req.params);
    const auditoriums = await this.service.listByCinemaId(cinemaId);

    res.status(200).json({
      data: auditoriums,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  getAuditorium = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuditoriumDto>>,
  ): Promise<void> => {
    const { auditoriumId } = parseOrThrow(auditoriumIdParamSchema, req.params);
    const auditorium = await this.service.getAuditoriumById(auditoriumId);

    res.status(200).json({
      data: auditorium,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  createAuditorium = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuditoriumDto>>,
  ): Promise<void> => {
    const body = parseOrThrow(createAuditoriumBodySchema, req.body);
    const auditorium = await this.service.createAuditorium(body, req.user);

    res.status(201).json({
      data: auditorium,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  updateAuditorium = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuditoriumDto>>,
  ): Promise<void> => {
    const { auditoriumId } = parseOrThrow(auditoriumIdParamSchema, req.params);
    const body = parseOrThrow(updateAuditoriumBodySchema, req.body);
    const auditorium = await this.service.updateAuditorium(auditoriumId, body, req.user);

    res.status(200).json({
      data: auditorium,
      meta: {
        requestId: req.requestId,
      },
    });
  };
}
