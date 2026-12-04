import { AppError } from '../../common/errors/AppError.js';
import {
  CinemasRepository,
  type CinemaDto,
  type ICinemasRepository,
} from './cinemas.repository.js';
import type {
  CreateCinemaInput,
  ListCinemasQuery,
  UpdateCinemaInput,
} from './cinemas.validators.js';

export interface ListCinemasResult {
  items: CinemaDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export class CinemasService {
  private readonly repository: ICinemasRepository;

  constructor(repository: ICinemasRepository = new CinemasRepository()) {
    this.repository = repository;
  }

  async listCinemas(query: ListCinemasQuery): Promise<ListCinemasResult> {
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

  async getCinemaById(cinemaId: string): Promise<CinemaDto> {
    const cinema = await this.repository.findById(cinemaId);
    if (!cinema) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Cinema ${cinemaId} was not found.`);
    }
    return cinema;
  }

  async createCinema(input: CreateCinemaInput): Promise<CinemaDto> {
    return this.repository.create(input);
  }

  async updateCinema(cinemaId: string, input: UpdateCinemaInput): Promise<CinemaDto> {
    const updated = await this.repository.update(cinemaId, input);
    if (!updated) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Cinema ${cinemaId} was not found.`);
    }
    return updated;
  }
}
