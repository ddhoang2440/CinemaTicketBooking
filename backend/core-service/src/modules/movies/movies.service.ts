import { AppError } from '../../common/errors/AppError.js';
import {
  MoviesRepository,
  type IMoviesRepository,
  type MovieAutocompleteItem,
  type MovieDto,
} from './movies.repository.js';
import type {
  AutocompleteMoviesQuery,
  CreateMovieInput,
  ListMoviesQuery,
  UpdateMovieInput,
} from './movies.validators.js';

export interface ListMoviesResult {
  items: MovieDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export class MoviesService {
  private readonly repository: IMoviesRepository;

  constructor(repository: IMoviesRepository = new MoviesRepository()) {
    this.repository = repository;
  }

  async listMovies(query: ListMoviesQuery): Promise<ListMoviesResult> {
    const { items, total } = await this.repository.findAll(query);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages,
    };
  }

  async autocompleteMovies(query: AutocompleteMoviesQuery): Promise<MovieAutocompleteItem[]> {
    return this.repository.autocomplete(query.q, query.limit);
  }

  async getMovieById(movieId: string): Promise<MovieDto> {
    const movie = await this.repository.findById(movieId);
    if (!movie) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Movie ${movieId} was not found.`);
    }
    return movie;
  }

  async createMovie(input: CreateMovieInput): Promise<MovieDto> {
    return this.repository.create(input);
  }

  async updateMovie(movieId: string, input: UpdateMovieInput): Promise<MovieDto> {
    const updated = await this.repository.update(movieId, input);
    if (!updated) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Movie ${movieId} was not found.`);
    }
    return updated;
  }

  async archiveMovie(movieId: string): Promise<void> {
    const archived = await this.repository.archive(movieId);
    if (!archived) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Movie ${movieId} was not found.`);
    }
  }
}
