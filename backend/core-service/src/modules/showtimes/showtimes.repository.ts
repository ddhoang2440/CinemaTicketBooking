import type { Knex } from 'knex';
import { throwMappedPgError } from '../../common/errors/pgErrors.js';
import { getDb } from '../../config/database.js';
import type {
  ListShowtimesQuery,
  ShowtimeFormat,
  ShowtimeState,
  SubtitleType,
} from './showtimes.types.js';

export interface ShowtimeRow {
  id: string;
  movie_id: string;
  cinema_id: string;
  auditorium_id: string;
  starts_at: Date | string;
  ends_at: Date | string;
  format: ShowtimeFormat;
  subtitle_type?: SubtitleType | null;
  state: ShowtimeState;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ShowtimeEnrichment {
  availableSeatsCount: number;
  isSoldOut: boolean;
  movieTitle?: string;
  cinemaName?: string;
  auditoriumName?: string;
  minPriceVnd: number | null;
}

export interface MovieRow {
  id: string;
  duration_min: number;
  status: string;
}

export interface CinemaRow {
  id: string;
  status: string;
}

export interface AuditoriumRow {
  id: string;
  cinema_id: string;
  supported_formats: string[];
  status: string;
}

export class ShowtimesRepository {
  private getClient(trx?: Knex.Transaction): Knex {
    return trx ?? getDb();
  }

  public async findMovieById(movieId: string, trx?: Knex.Transaction): Promise<MovieRow | null> {
    const db = this.getClient(trx);
    const row = await db<MovieRow>('core.movies')
      .select('id', 'duration_min', 'status')
      .where('id', movieId)
      .first();
    return row ?? null;
  }

  public async findCinemaById(cinemaId: string, trx?: Knex.Transaction): Promise<CinemaRow | null> {
    const db = this.getClient(trx);
    const row = await db<CinemaRow>('core.cinemas')
      .select('id', 'status')
      .where('id', cinemaId)
      .first();
    return row ?? null;
  }

  public async findAuditoriumById(
    auditoriumId: string,
    trx?: Knex.Transaction,
  ): Promise<AuditoriumRow | null> {
    const db = this.getClient(trx);
    const row = await db<AuditoriumRow>('core.auditoriums')
      .select('id', 'cinema_id', 'supported_formats', 'status')
      .where('id', auditoriumId)
      .first();
    return row ?? null;
  }

  public async findShowtimeById(
    showtimeId: string,
    options: { forUpdate?: boolean } = {},
    trx?: Knex.Transaction,
  ): Promise<ShowtimeRow | null> {
    const db = this.getClient(trx);
    let query = db<ShowtimeRow>('core.showtimes').select('*').where('id', showtimeId);
    if (options.forUpdate) {
      query = query.forUpdate();
    }
    const row = await query.first();
    return row ?? null;
  }

  public async listShowtimes(
    filters: ListShowtimesQuery,
    trx?: Knex.Transaction,
  ): Promise<{ rows: ShowtimeRow[]; total: number }> {
    const db = this.getClient(trx);
    let baseQuery = db<ShowtimeRow>('core.showtimes');

    if (filters.movieId) {
      baseQuery = baseQuery.where('movie_id', filters.movieId);
    }
    if (filters.cinemaId) {
      baseQuery = baseQuery.where('cinema_id', filters.cinemaId);
    }
    if (filters.auditoriumId) {
      baseQuery = baseQuery.where('auditorium_id', filters.auditoriumId);
    }
    if (filters.format) {
      baseQuery = baseQuery.where('format', filters.format);
    }
    if (filters.state) {
      baseQuery = baseQuery.where('state', filters.state);
    }
    if (filters.date) {
      baseQuery = baseQuery
        .whereRaw("starts_at >= (?::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')", [
          filters.date,
        ])
        .whereRaw("starts_at < ((?::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')", [
          filters.date,
        ]);
    }

    const countResult = await baseQuery.clone().count<{ count: string }[]>('id as count');
    const total = Number(countResult[0]?.count ?? 0);

    const offset = (filters.page - 1) * filters.pageSize;
    const rows = await baseQuery
      .clone()
      .select('*')
      .orderBy('starts_at', 'asc')
      .orderBy('id', 'asc')
      .limit(filters.pageSize)
      .offset(offset);

    return { rows, total };
  }

  public async enrichShowtimes(
    rows: ShowtimeRow[],
    trx?: Knex.Transaction,
  ): Promise<Map<string, ShowtimeEnrichment>> {
    const result = new Map<string, ShowtimeEnrichment>();
    if (rows.length === 0) return result;

    const db = this.getClient(trx);
    const showtimeIds = rows.map((r) => r.id);
    const movieIds = [...new Set(rows.map((r) => r.movie_id))];
    const cinemaIds = [...new Set(rows.map((r) => r.cinema_id))];
    const auditoriumIds = [...new Set(rows.map((r) => r.auditorium_id))];

    const [movies, cinemas, auditoriums, availCounts, minPrices] = await Promise.all([
      db('core.movies').whereIn('id', movieIds).select<{ id: string; title: string }[]>('id', 'title'),
      db('core.cinemas').whereIn('id', cinemaIds).select<{ id: string; name: string }[]>('id', 'name'),
      db('core.auditoriums')
        .whereIn('id', auditoriumIds)
        .select<{ id: string; name: string }[]>('id', 'name'),
      db.raw<{ rows: Array<{ showtime_id: string; total: string }> }>(
        `
        WITH candidate_seats AS (
          SELECT
            shw.id AS showtime_id,
            s.id AS seat_id,
            s.couple_pair_id,
            (
              shw.state = 'on_sale'
              AND s.is_active = true
              AND tp.amount_vnd IS NOT NULL
              AND sa.id IS NULL
              AND sh.id IS NULL
            ) AS is_self_available
          FROM core.showtimes shw
          INNER JOIN core.seats s
            ON s.auditorium_id = shw.auditorium_id
          LEFT JOIN core.ticket_prices tp
            ON tp.showtime_id = shw.id
           AND tp.seat_type = s.seat_type
          LEFT JOIN core.seat_allocations sa
            ON sa.showtime_id = shw.id
           AND sa.seat_id = s.id
           AND sa.status = 'active'
          LEFT JOIN core.seat_holds sh
            ON sh.showtime_id = shw.id
           AND sh.seat_id = s.id
           AND sh.status = 'active'
           AND sh.expires_at > transaction_timestamp()
          WHERE shw.id = ANY(?::uuid[])
        )
        SELECT
          cs.showtime_id,
          COUNT(*)::text AS total
        FROM candidate_seats cs
        WHERE cs.is_self_available = true
          AND (
            cs.couple_pair_id IS NULL
            OR NOT EXISTS (
              SELECT 1
              FROM candidate_seats partner
              WHERE partner.showtime_id = cs.showtime_id
                AND partner.couple_pair_id = cs.couple_pair_id
                AND partner.seat_id <> cs.seat_id
                AND partner.is_self_available = false
            )
          )
        GROUP BY cs.showtime_id
        `,
        [showtimeIds],
      ),
      db('core.ticket_prices')
        .whereIn('showtime_id', showtimeIds)
        .groupBy('showtime_id')
        .select<{ showtime_id: string; min_price: string }[]>('showtime_id', db.raw('MIN(amount_vnd)::text as min_price')),
    ]);

    const movieMap = new Map(movies.map((m) => [m.id, m.title]));
    const cinemaMap = new Map(cinemas.map((c) => [c.id, c.name]));
    const audMap = new Map(auditoriums.map((a) => [a.id, a.name]));
    const availMap = new Map(availCounts.rows.map((a) => [a.showtime_id, Number(a.total)]));
    const priceMap = new Map(minPrices.map((p) => [p.showtime_id, Number(p.min_price)]));

    for (const row of rows) {
      const availableSeatsCount = row.state === 'on_sale' ? (availMap.get(row.id) ?? 0) : 0;
      result.set(row.id, {
        availableSeatsCount,
        isSoldOut: row.state === 'on_sale' && availableSeatsCount <= 0,
        movieTitle: movieMap.get(row.movie_id),
        cinemaName: cinemaMap.get(row.cinema_id),
        auditoriumName: audMap.get(row.auditorium_id),
        minPriceVnd: priceMap.get(row.id) ?? null,
      });
    }

    return result;
  }

  public async insertShowtime(
    input: {
      movie_id: string;
      cinema_id: string;
      auditorium_id: string;
      starts_at: string;
      ends_at: string;
      format: ShowtimeFormat;
      subtitle_type?: SubtitleType | null;
      state: ShowtimeState;
    },
    trx: Knex.Transaction,
  ): Promise<ShowtimeRow> {
    try {
      const inserted = await trx<ShowtimeRow>('core.showtimes').insert(input).returning('*');
      const row = inserted[0];
      if (!row) {
        throw new Error('Failed to insert showtime row.');
      }
      return row;
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  public async updateShowtime(
    showtimeId: string,
    patch: {
      starts_at?: string;
      ends_at?: string;
      format?: ShowtimeFormat;
      subtitle_type?: SubtitleType | null;
      state?: ShowtimeState;
    },
    trx: Knex.Transaction,
  ): Promise<ShowtimeRow> {
    try {
      const updated = await trx<ShowtimeRow>('core.showtimes')
        .where('id', showtimeId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      const row = updated[0];
      if (!row) {
        throw new Error('Failed to update showtime row.');
      }
      return row;
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  public async hasActiveReservations(
    showtimeId: string,
    trx: Knex.Transaction,
  ): Promise<boolean> {
    const result = await trx.raw<{ rows: Array<{ has_active: boolean }> }>(
      `
      SELECT (
        EXISTS (
          SELECT 1
          FROM core.seat_holds sh
          WHERE sh.showtime_id = ?
            AND sh.status = 'active'
            AND sh.expires_at > transaction_timestamp()
        )
        OR EXISTS (
          SELECT 1
          FROM core.seat_allocations sa
          WHERE sa.showtime_id = ?
            AND sa.status = 'active'
        )
        OR EXISTS (
          SELECT 1
          FROM core.bookings b
          INNER JOIN core.seat_hold_groups g ON g.id = b.hold_group_id
          WHERE g.showtime_id = ?
            AND b.status IN ('pending_payment', 'confirmed', 'cancellation_pending')
        )
      ) AS has_active
      `,
      [showtimeId, showtimeId, showtimeId],
    );

    return Boolean(result.rows[0]?.has_active);
  }
}
