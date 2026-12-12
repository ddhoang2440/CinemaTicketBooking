import type { Knex } from 'knex';
import { getDb } from '../../config/database.js';
import { escapeLikePattern } from '../../common/validators/index.js';
import type {
  AgeRating,
  CreateMovieInput,
  ListMoviesQuery,
  MovieFormat,
  MovieSortField,
  MovieStatus,
  UpdateMovieInput,
} from './movies.validators.js';

export interface MovieRecord {
  id: string;
  title: string;
  synopsis: string | null;
  duration_min: number;
  age_rating: AgeRating;
  poster_url: string | null;
  backdrop_url?: string | null;
  genre?: string | null;
  director?: string | null;
  cast_list?: string | null;
  trailer_url?: string | null;
  formats?: MovieFormat[];
  is_hot?: boolean;
  release_date: string | Date | null;
  status: MovieStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface MovieDto {
  id: string;
  title: string;
  synopsis: string | null;
  durationMin: number;
  ageRating: AgeRating;
  posterUrl: string | null;
  backdropUrl?: string | null;
  genre?: string | null;
  director?: string | null;
  cast?: string | null;
  trailerUrl?: string | null;
  formats?: MovieFormat[];
  isHot?: boolean;
  releaseDate: string | null;
  status: MovieStatus;
}

export interface MovieAutocompleteItem {
  id: string;
  title: string;
  posterUrl: string | null;
  ageRating: AgeRating;
  status: MovieStatus;
}

export interface PaginatedMoviesResult {
  items: MovieDto[];
  total: number;
}

export interface IMoviesRepository {
  findAll(query: ListMoviesQuery): Promise<PaginatedMoviesResult>;
  autocomplete(q: string, limit: number): Promise<MovieAutocompleteItem[]>;
  findById(id: string): Promise<MovieDto | null>;
  create(input: CreateMovieInput): Promise<MovieDto>;
  update(id: string, input: UpdateMovieInput): Promise<MovieDto | null>;
  archive(id: string): Promise<boolean>;
}

// Strict column allowlist to prevent SQL injection in ORDER BY (§3.1)
const SORT_COLUMN_MAP: Record<MovieSortField, string> = {
  releaseDate: 'm.release_date',
  title: 'm.title',
  createdAt: 'm.created_at',
  durationMin: 'm.duration_min',
};

function formatDateOnly(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return value.slice(0, 10);
}

export function mapMovieRecordToDto(row: MovieRecord): MovieDto {
  return {
    id: row.id,
    title: row.title,
    synopsis: row.synopsis,
    durationMin: row.duration_min,
    ageRating: row.age_rating,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url ?? null,
    genre: row.genre ?? null,
    director: row.director ?? null,
    cast: row.cast_list ?? null,
    trailerUrl: row.trailer_url ?? null,
    formats: Array.isArray(row.formats) && row.formats.length > 0 ? row.formats : ['2D'],
    isHot: Boolean(row.is_hot),
    releaseDate: formatDateOnly(row.release_date),
    status: row.status,
  };
}

/**
 * Converts a local Vietnam date (Asia/Ho_Chi_Minh, UTC+7) into a half-open UTC ISO range [startUtc, endUtc).
 */
export function buildHoChiMinhDateRangeUtc(date: string): { startUtc: string; endUtc: string } {
  const start = new Date(`${date}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return {
    startUtc: start.toISOString(),
    endUtc: end.toISOString(),
  };
}

export class MoviesRepository implements IMoviesRepository {
  private readonly dbProvider: () => Knex;

  constructor(db?: Knex) {
    this.dbProvider = db ? () => db : getDb;
  }

  private get db(): Knex {
    return this.dbProvider();
  }

  private applyFilters(qb: Knex.QueryBuilder, query: ListMoviesQuery): void {
    if (query.q && query.q.length > 0) {
      const escaped = escapeLikePattern(query.q);
      qb.whereRaw("m.title ILIKE ? ESCAPE '\\'", [`%${escaped}%`]);
    }

    if (query.status) {
      qb.where('m.status', query.status);
    }

    if (query.ageRating) {
      qb.where('m.age_rating', query.ageRating);
    }

    if (query.genre && query.genre.length > 0) {
      const escapedGenre = escapeLikePattern(query.genre);
      qb.whereRaw("m.genre ILIKE ? ESCAPE '\\'", [`%${escapedGenre}%`]);
    }

    if (query.isHot !== undefined) {
      qb.where('m.is_hot', query.isHot);
    }

    // SCRUM-43: Filter movies by cinema, date, format (2D/3D/IMAX), and time window via core.showtimes
    const hasShowtimeFilter = Boolean(
      query.cinemaId || query.date || query.format || query.timeFrom || query.timeTo,
    );

    if (hasShowtimeFilter) {
      qb.whereExists(function filterByShowtimes() {
        this.select(1)
          .from('core.showtimes as s')
          .whereRaw('s.movie_id = m.id')
          .where('s.state', 'on_sale');

        if (query.cinemaId) {
          this.where('s.cinema_id', query.cinemaId);
        }

        if (query.format) {
          this.where('s.format', query.format);
        }

        if (query.date) {
          const { startUtc, endUtc } = buildHoChiMinhDateRangeUtc(query.date);
          this.where('s.starts_at', '>=', startUtc).where('s.starts_at', '<', endUtc);
        }

        if (query.timeFrom) {
          this.whereRaw(
            "to_char(s.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') >= ?",
            [query.timeFrom],
          );
        }

        if (query.timeTo) {
          this.whereRaw(
            "to_char(s.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') <= ?",
            [query.timeTo],
          );
        }
      });
    }
  }

  async findAll(query: ListMoviesQuery): Promise<PaginatedMoviesResult> {
    const offset = (query.page - 1) * query.pageSize;
    const sortColumn = SORT_COLUMN_MAP[query.sortBy];

    const countQuery = this.db('core.movies as m');
    this.applyFilters(countQuery, query);
    const countResult = (await countQuery.count<{ count: string }>('m.id as count').first()) as
      | { count: string }
      | undefined;
    const total = Number(countResult?.count ?? 0);

    const dataQuery = this.db<MovieRecord>('core.movies as m').select(
      'm.id',
      'm.title',
      'm.synopsis',
      'm.duration_min',
      'm.age_rating',
      'm.poster_url',
      'm.backdrop_url',
      'm.genre',
      'm.director',
      'm.cast_list',
      'm.trailer_url',
      'm.formats',
      'm.is_hot',
      'm.release_date',
      'm.status',
      'm.created_at',
      'm.updated_at',
    );
    this.applyFilters(dataQuery, query);

    const rows = (await dataQuery
      .orderBy(sortColumn, query.sortOrder)
      .orderBy('m.id', 'asc')
      .limit(query.pageSize)
      .offset(offset)) as MovieRecord[];

    return {
      items: rows.map(mapMovieRecordToDto),
      total,
    };
  }

  async autocomplete(q: string, limit: number): Promise<MovieAutocompleteItem[]> {
    const escaped = escapeLikePattern(q);
    const prefixPattern = `${escaped}%`;
    const containsPattern = `%${escaped}%`;

    const rows = (await this.db<MovieRecord>('core.movies')
      .select('id', 'title', 'poster_url', 'age_rating', 'status')
      .whereNotIn('status', ['hidden', 'inactive'])
      .whereRaw("title ILIKE ? ESCAPE '\\'", [containsPattern])
      .orderByRaw("CASE WHEN title ILIKE ? ESCAPE '\\' THEN 0 ELSE 1 END ASC", [prefixPattern])
      .orderBy('title', 'asc')
      .limit(limit)) as Pick<MovieRecord, 'id' | 'title' | 'poster_url' | 'age_rating' | 'status'>[];

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      posterUrl: row.poster_url,
      ageRating: row.age_rating,
      status: row.status,
    }));
  }

  async findById(id: string): Promise<MovieDto | null> {
    const row = await this.db<MovieRecord>('core.movies').where({ id }).first();
    return row ? mapMovieRecordToDto(row) : null;
  }

  async create(input: CreateMovieInput): Promise<MovieDto> {
    const [created] = await this.db<MovieRecord>('core.movies')
      .insert({
        title: input.title,
        synopsis: input.synopsis ?? null,
        duration_min: input.durationMin,
        age_rating: input.ageRating,
        poster_url: input.posterUrl ?? null,
        backdrop_url: input.backdropUrl ?? null,
        genre: input.genre ?? null,
        director: input.director ?? null,
        cast_list: input.cast ?? null,
        trailer_url: input.trailerUrl ?? null,
        formats: input.formats,
        is_hot: input.isHot,
        release_date: input.releaseDate ?? null,
        status: input.status,
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to insert movie record');
    }
    return mapMovieRecordToDto(created);
  }

  async update(id: string, input: UpdateMovieInput): Promise<MovieDto | null> {
    const patch: Record<string, unknown> = {
      updated_at: this.db.fn.now(),
    };
    if (input.title !== undefined) patch.title = input.title;
    if (input.synopsis !== undefined) patch.synopsis = input.synopsis;
    if (input.durationMin !== undefined) patch.duration_min = input.durationMin;
    if (input.ageRating !== undefined) patch.age_rating = input.ageRating;
    if (input.posterUrl !== undefined) patch.poster_url = input.posterUrl;
    if (input.backdropUrl !== undefined) patch.backdrop_url = input.backdropUrl;
    if (input.genre !== undefined) patch.genre = input.genre;
    if (input.director !== undefined) patch.director = input.director;
    if (input.cast !== undefined) patch.cast_list = input.cast;
    if (input.trailerUrl !== undefined) patch.trailer_url = input.trailerUrl;
    if (input.formats !== undefined) patch.formats = input.formats;
    if (input.isHot !== undefined) patch.is_hot = input.isHot;
    if (input.releaseDate !== undefined) patch.release_date = input.releaseDate;
    if (input.status !== undefined) patch.status = input.status;

    const [updated] = await this.db<MovieRecord>('core.movies')
      .where({ id })
      .update(patch)
      .returning('*');

    return updated ? mapMovieRecordToDto(updated) : null;
  }

  async archive(id: string): Promise<boolean> {
    const affected = await this.db('core.movies').where({ id }).update({
      status: 'hidden',
      updated_at: this.db.fn.now(),
    });
    return affected > 0;
  }
}
