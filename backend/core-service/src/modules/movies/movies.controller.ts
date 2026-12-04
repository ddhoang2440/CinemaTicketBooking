import type { Request, Response } from 'express';
import type { ApiPaginatedResponse, ApiSuccessResponse } from '@cinema/shared-types';
import { parseOrThrow } from '../../common/validators/index.js';
import type { MovieAutocompleteItem, MovieDto } from './movies.repository.js';
import { MoviesService } from './movies.service.js';
import {
  autocompleteMoviesQuerySchema,
  createMovieBodySchema,
  listMoviesQuerySchema,
  movieIdParamSchema,
  updateMovieBodySchema,
} from './movies.validators.js';

export class MoviesController {
  private readonly service: MoviesService;

  constructor(service: MoviesService = new MoviesService()) {
    this.service = service;
  }

  listMovies = async (
    req: Request,
    res: Response<ApiPaginatedResponse<MovieDto>>,
  ): Promise<void> => {
    const query = parseOrThrow(listMoviesQuerySchema, req.query);
    const result = await this.service.listMovies(query);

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

  autocompleteMovies = async (
    req: Request,
    res: Response<ApiSuccessResponse<MovieAutocompleteItem[]>>,
  ): Promise<void> => {
    const query = parseOrThrow(autocompleteMoviesQuerySchema, req.query);
    const items = await this.service.autocompleteMovies(query);

    res.status(200).json({
      data: items,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  getMovie = async (
    req: Request,
    res: Response<ApiSuccessResponse<MovieDto>>,
  ): Promise<void> => {
    const { movieId } = parseOrThrow(movieIdParamSchema, req.params);
    const movie = await this.service.getMovieById(movieId);

    res.status(200).json({
      data: movie,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  createMovie = async (
    req: Request,
    res: Response<ApiSuccessResponse<MovieDto>>,
  ): Promise<void> => {
    const body = parseOrThrow(createMovieBodySchema, req.body);
    const movie = await this.service.createMovie(body);

    res.status(201).json({
      data: movie,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  updateMovie = async (
    req: Request,
    res: Response<ApiSuccessResponse<MovieDto>>,
  ): Promise<void> => {
    const { movieId } = parseOrThrow(movieIdParamSchema, req.params);
    const body = parseOrThrow(updateMovieBodySchema, req.body);
    const movie = await this.service.updateMovie(movieId, body);

    res.status(200).json({
      data: movie,
      meta: {
        requestId: req.requestId,
      },
    });
  };

  archiveMovie = async (req: Request, res: Response): Promise<void> => {
    const { movieId } = parseOrThrow(movieIdParamSchema, req.params);
    await this.service.archiveMovie(movieId);
    res.status(204).send();
  };
}
