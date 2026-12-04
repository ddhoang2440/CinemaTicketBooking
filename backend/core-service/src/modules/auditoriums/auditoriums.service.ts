import { AppError } from '../../common/errors/AppError.js';
import type { AuthenticatedUser } from '../../common/types/index.js';
import {
  AuditoriumsRepository,
  type AuditoriumDto,
  type IAuditoriumsRepository,
} from './auditoriums.repository.js';
import type {
  CreateAuditoriumInput,
  UpdateAuditoriumInput,
} from './auditoriums.validators.js';

export class AuditoriumsService {
  private readonly repository: IAuditoriumsRepository;

  constructor(repository: IAuditoriumsRepository = new AuditoriumsRepository()) {
    this.repository = repository;
  }

  async listByCinemaId(cinemaId: string): Promise<AuditoriumDto[]> {
    const exists = await this.repository.cinemaExists(cinemaId);
    if (!exists) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Cinema ${cinemaId} was not found.`);
    }
    return this.repository.findByCinemaId(cinemaId);
  }

  async getAuditoriumById(auditoriumId: string): Promise<AuditoriumDto> {
    const auditorium = await this.repository.findById(auditoriumId);
    if (!auditorium) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Auditorium ${auditoriumId} was not found.`);
    }
    return auditorium;
  }

  private isAdminActor(actor: AuthenticatedUser): boolean {
    const actorRoles = actor.roles ?? (actor.role ? [actor.role] : []);
    return actorRoles.includes('admin');
  }

  async createAuditorium(
    input: CreateAuditoriumInput,
    actor?: AuthenticatedUser,
  ): Promise<AuditoriumDto> {
    if (actor && !this.isAdminActor(actor)) {
      if (!actor.cinemaId || actor.cinemaId !== input.cinemaId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You are not authorized to create an auditorium for this cinema.',
        );
      }
    }

    const exists = await this.repository.cinemaExists(input.cinemaId);
    if (!exists) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Cinema ${input.cinemaId} was not found.`);
    }

    const duplicate = await this.repository.findByCinemaAndName(input.cinemaId, input.name);
    if (duplicate) {
      throw new AppError(
        409,
        'CONFLICT',
        `Auditorium "${input.name}" already exists in cinema ${input.cinemaId}.`,
      );
    }

    return this.repository.create(input);
  }

  async updateAuditorium(
    auditoriumId: string,
    input: UpdateAuditoriumInput,
    actor?: AuthenticatedUser,
  ): Promise<AuditoriumDto> {
    const existing = await this.repository.findById(auditoriumId);
    if (!existing) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Auditorium ${auditoriumId} was not found.`);
    }

    // Cinema scoping for non-admin managers (prevents IDOR across cinemas per §3.1)
    if (actor && !this.isAdminActor(actor)) {
      if (!actor.cinemaId || actor.cinemaId !== existing.cinemaId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You are not authorized to update auditoriums for this cinema.',
        );
      }
    }

    if (input.name && input.name !== existing.name) {
      const duplicate = await this.repository.findByCinemaAndName(existing.cinemaId, input.name);
      if (duplicate && duplicate.id !== auditoriumId) {
        throw new AppError(
          409,
          'CONFLICT',
          `Auditorium "${input.name}" already exists in cinema ${existing.cinemaId}.`,
        );
      }
    }

    const updated = await this.repository.update(auditoriumId, input);
    if (!updated) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Auditorium ${auditoriumId} was not found.`);
    }
    return updated;
  }
}
