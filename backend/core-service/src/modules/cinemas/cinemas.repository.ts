import type { Knex } from 'knex';
import { getDb } from '../../config/database.js';
import { escapeLikePattern } from '../../common/validators/index.js';
import type {
  CinemaStatus,
  CreateCinemaInput,
  ListCinemasQuery,
  UpdateCinemaInput,
} from './cinemas.validators.js';

export interface CinemaRecord {
  id: string;
  name: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  status: CinemaStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface CinemaDto {
  id: string;
  name: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  status: CinemaStatus;
}

export interface PaginatedCinemasResult {
  items: CinemaDto[];
  total: number;
}

export interface ICinemasRepository {
  findAll(query: ListCinemasQuery): Promise<PaginatedCinemasResult>;
  findById(id: string): Promise<CinemaDto | null>;
  create(input: CreateCinemaInput): Promise<CinemaDto>;
  update(id: string, input: UpdateCinemaInput): Promise<CinemaDto | null>;
}

export function mapCinemaRecordToDto(row: CinemaRecord): CinemaDto {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    city: row.city,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    status: row.status,
  };
}

export class CinemasRepository implements ICinemasRepository {
  private readonly dbProvider: () => Knex;

  constructor(db?: Knex) {
    this.dbProvider = db ? () => db : getDb;
  }

  private get db(): Knex {
    return this.dbProvider();
  }

  private applyFilters(qb: Knex.QueryBuilder, query: ListCinemasQuery): void {
    if (query.q && query.q.length > 0) {
      const escaped = escapeLikePattern(query.q);
      qb.where(function searchNameOrAddress() {
        this.whereRaw("name ILIKE ? ESCAPE '\\'", [`%${escaped}%`]).orWhereRaw(
          "address ILIKE ? ESCAPE '\\'",
          [`%${escaped}%`],
        );
      });
    }

    if (query.city && query.city.length > 0) {
      const escapedCity = escapeLikePattern(query.city);
      qb.whereRaw("city ILIKE ? ESCAPE '\\'", [escapedCity]);
    }

    if (query.status) {
      qb.where('status', query.status);
    }
  }

  async findAll(query: ListCinemasQuery): Promise<PaginatedCinemasResult> {
    const offset = (query.page - 1) * query.pageSize;

    const countQuery = this.db('core.cinemas');
    this.applyFilters(countQuery, query);
    const countResult = (await countQuery.count<{ count: string }>('id as count').first()) as
      | { count: string }
      | undefined;
    const total = Number(countResult?.count ?? 0);

    const dataQuery = this.db<CinemaRecord>('core.cinemas').select(
      'id',
      'name',
      'address',
      'city',
      'latitude',
      'longitude',
      'status',
      'created_at',
      'updated_at',
    );
    this.applyFilters(dataQuery, query);

    const rows = (await dataQuery
      .orderBy('city', 'asc')
      .orderBy('name', 'asc')
      .limit(query.pageSize)
      .offset(offset)) as CinemaRecord[];

    return {
      items: rows.map(mapCinemaRecordToDto),
      total,
    };
  }

  async findById(id: string): Promise<CinemaDto | null> {
    const row = await this.db<CinemaRecord>('core.cinemas').where({ id }).first();
    return row ? mapCinemaRecordToDto(row) : null;
  }

  async create(input: CreateCinemaInput): Promise<CinemaDto> {
    const [created] = await this.db<CinemaRecord>('core.cinemas')
      .insert({
        name: input.name,
        address: input.address,
        city: input.city,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        status: input.status,
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to insert cinema record');
    }
    return mapCinemaRecordToDto(created);
  }

  async update(id: string, input: UpdateCinemaInput): Promise<CinemaDto | null> {
    const patch: Record<string, unknown> = {
      updated_at: this.db.fn.now(),
    };
    if (input.name !== undefined) patch.name = input.name;
    if (input.address !== undefined) patch.address = input.address;
    if (input.city !== undefined) patch.city = input.city;
    if (input.latitude !== undefined) patch.latitude = input.latitude;
    if (input.longitude !== undefined) patch.longitude = input.longitude;
    if (input.status !== undefined) patch.status = input.status;

    const [updated] = await this.db<CinemaRecord>('core.cinemas')
      .where({ id })
      .update(patch)
      .returning('*');

    return updated ? mapCinemaRecordToDto(updated) : null;
  }
}
