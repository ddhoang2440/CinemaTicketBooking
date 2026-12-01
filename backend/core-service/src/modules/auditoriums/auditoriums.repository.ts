import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import type {
  AuditoriumFormat,
  AuditoriumStatus,
  CreateAuditoriumInput,
  UpdateAuditoriumInput,
} from './auditoriums.validators.js';

export interface AuditoriumRecord {
  id: string;
  cinema_id: string;
  name: string;
  total_seats: number;
  supported_formats: AuditoriumFormat[];
  status: AuditoriumStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface AuditoriumDto {
  id: string;
  cinemaId: string;
  name: string;
  totalSeats: number;
  supportedFormats: AuditoriumFormat[];
  status: AuditoriumStatus;
}

export interface IAuditoriumsRepository {
  cinemaExists(cinemaId: string): Promise<boolean>;
  findByCinemaId(cinemaId: string): Promise<AuditoriumDto[]>;
  findById(id: string): Promise<AuditoriumDto | null>;
  findByCinemaAndName(cinemaId: string, name: string): Promise<AuditoriumDto | null>;
  create(input: CreateAuditoriumInput): Promise<AuditoriumDto>;
  update(id: string, input: UpdateAuditoriumInput): Promise<AuditoriumDto | null>;
}

export function mapAuditoriumRecordToDto(row: AuditoriumRecord): AuditoriumDto {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    totalSeats: row.total_seats,
    supportedFormats: Array.isArray(row.supported_formats) ? row.supported_formats : [],
    status: row.status,
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === '23505'
  );
}

export class AuditoriumsRepository implements IAuditoriumsRepository {
  private readonly dbProvider: () => Knex;

  constructor(db?: Knex) {
    this.dbProvider = db ? () => db : getDb;
  }

  private get db(): Knex {
    return this.dbProvider();
  }

  async cinemaExists(cinemaId: string): Promise<boolean> {
    const row = await this.db('core.cinemas').select('id').where({ id: cinemaId }).first();
    return Boolean(row);
  }

  async findByCinemaId(cinemaId: string): Promise<AuditoriumDto[]> {
    const rows = (await this.db<AuditoriumRecord>('core.auditoriums')
      .select(
        'id',
        'cinema_id',
        'name',
        'total_seats',
        'supported_formats',
        'status',
        'created_at',
        'updated_at',
      )
      .where({ cinema_id: cinemaId })
      .orderBy('name', 'asc')) as AuditoriumRecord[];

    return rows.map(mapAuditoriumRecordToDto);
  }

  async findById(id: string): Promise<AuditoriumDto | null> {
    const row = await this.db<AuditoriumRecord>('core.auditoriums').where({ id }).first();
    return row ? mapAuditoriumRecordToDto(row) : null;
  }

  async findByCinemaAndName(cinemaId: string, name: string): Promise<AuditoriumDto | null> {
    const row = await this.db<AuditoriumRecord>('core.auditoriums')
      .where({ cinema_id: cinemaId, name })
      .first();
    return row ? mapAuditoriumRecordToDto(row) : null;
  }

  async create(input: CreateAuditoriumInput): Promise<AuditoriumDto> {
    try {
      const [created] = await this.db<AuditoriumRecord>('core.auditoriums')
        .insert({
          cinema_id: input.cinemaId,
          name: input.name,
          total_seats: input.totalSeats,
          supported_formats: input.supportedFormats,
          status: input.status,
        })
        .returning('*');

      if (!created) {
        throw new Error('Failed to insert auditorium record');
      }
      return mapAuditoriumRecordToDto(created);
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new AppError(
          409,
          'CONFLICT',
          `Auditorium "${input.name}" already exists in cinema ${input.cinemaId}.`,
        );
      }
      throw err;
    }
  }

  async update(id: string, input: UpdateAuditoriumInput): Promise<AuditoriumDto | null> {
    const patch: Record<string, unknown> = {
      updated_at: this.db.fn.now(),
    };
    if (input.name !== undefined) patch.name = input.name;
    if (input.supportedFormats !== undefined) patch.supported_formats = input.supportedFormats;
    if (input.totalSeats !== undefined) patch.total_seats = input.totalSeats;
    if (input.status !== undefined) patch.status = input.status;

    try {
      const [updated] = await this.db<AuditoriumRecord>('core.auditoriums')
        .where({ id })
        .update(patch)
        .returning('*');

      return updated ? mapAuditoriumRecordToDto(updated) : null;
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new AppError(
          409,
          'CONFLICT',
          `Auditorium name "${input.name ?? ''}" already exists in this cinema.`,
        );
      }
      throw err;
    }
  }
}
