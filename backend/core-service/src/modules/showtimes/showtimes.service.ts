import { AppError } from '../../common/errors/AppError.js';
import { assertCinemaScope, type AuthContext } from '../../common/middleware/auth.js';
import { withTransaction } from '../../config/database.js';
import {
  ShowtimesRepository,
  type ShowtimeEnrichment,
  type ShowtimeRow,
} from './showtimes.repository.js';
import {
  SHOWTIME_WRITE_ROLES,
  VALID_SHOWTIME_TRANSITIONS,
  type CreateShowtimeInput,
  type ListShowtimesQuery,
  type ListShowtimesResult,
  type ShowtimeDto,
  type ShowtimeState,
  type UpdateShowtimeInput,
} from './showtimes.types.js';

function toUtcIso(value: Date | string): string {
  return new Date(value).toISOString();
}

function toShowtimeDto(row: ShowtimeRow, enriched?: ShowtimeEnrichment): ShowtimeDto {
  return {
    id: row.id,
    movieId: row.movie_id,
    cinemaId: row.cinema_id,
    auditoriumId: row.auditorium_id,
    startsAt: toUtcIso(row.starts_at),
    endsAt: toUtcIso(row.ends_at),
    format: row.format,
    subtitleType: row.subtitle_type ?? null,
    state: row.state,
    ...(enriched ? enriched : {}),
  };
}

export class ShowtimesService {
  private readonly repository: ShowtimesRepository;

  constructor(repository: ShowtimesRepository = new ShowtimesRepository()) {
    this.repository = repository;
  }

  public async listShowtimes(filters: ListShowtimesQuery): Promise<ListShowtimesResult> {
    const { rows, total } = await this.repository.listShowtimes(filters);
    const enrichedMap = await this.repository.enrichShowtimes(rows);
    const totalPages = total === 0 ? 0 : Math.ceil(total / filters.pageSize);
    return {
      items: rows.map((row) => toShowtimeDto(row, enrichedMap.get(row.id))),
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages,
      },
    };
  }

  public async getShowtimeById(showtimeId: string): Promise<ShowtimeDto> {
    const row = await this.repository.findShowtimeById(showtimeId);
    if (!row) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
    }
    const enrichedMap = await this.repository.enrichShowtimes([row]);
    return toShowtimeDto(row, enrichedMap.get(row.id));
  }

  public async createShowtime(
    input: CreateShowtimeInput,
    auth: AuthContext | undefined,
  ): Promise<ShowtimeDto> {
    return withTransaction(async (trx) => {
      const auditorium = await this.repository.findAuditoriumById(input.auditoriumId, trx);
      if (!auditorium) {
        throw new AppError(404, 'AUDITORIUM_NOT_FOUND', 'Auditorium was not found.');
      }
      if (auditorium.status !== 'active') {
        throw new AppError(422, 'AUDITORIUM_INACTIVE', 'Auditorium is not active for scheduling.');
      }

      if (
        input.cinemaId !== undefined &&
        auditorium.cinema_id.toLowerCase() !== input.cinemaId.toLowerCase()
      ) {
        throw new AppError(
          422,
          'AUDITORIUM_CINEMA_MISMATCH',
          'Auditorium does not belong to the specified cinema.',
        );
      }

      const cinema = await this.repository.findCinemaById(auditorium.cinema_id, trx);
      if (!cinema) {
        throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema was not found.');
      }
      if (cinema.status !== 'active') {
        throw new AppError(422, 'CINEMA_INACTIVE', 'Cinema is not active for scheduling.');
      }

      assertCinemaScope(auth, auditorium.cinema_id, SHOWTIME_WRITE_ROLES);

      const movie = await this.repository.findMovieById(input.movieId, trx);
      if (!movie) {
        throw new AppError(404, 'MOVIE_NOT_FOUND', 'Movie was not found.');
      }
      if (movie.status === 'inactive' || movie.status === 'hidden') {
        throw new AppError(422, 'MOVIE_UNAVAILABLE', 'Movie is not available for scheduling.');
      }

      if (!auditorium.supported_formats.includes(input.format)) {
        throw new AppError(
          422,
          'UNSUPPORTED_FORMAT',
          `Auditorium does not support format ${input.format}.`,
        );
      }

      const startsAtMs = Date.parse(input.startsAt);
      const minEndsAtMs = startsAtMs + movie.duration_min * 60_000;
      let endsAtIso: string;

      if (input.endsAt !== undefined) {
        const endsAtMs = Date.parse(input.endsAt);
        if (endsAtMs <= startsAtMs) {
          throw new AppError(422, 'INVALID_TIME_RANGE', 'endsAt must be strictly after startsAt.');
        }
        if (endsAtMs < minEndsAtMs) {
          throw new AppError(
            422,
            'INVALID_TIME_RANGE',
            'endsAt must cover the full movie duration.',
          );
        }
        endsAtIso = new Date(endsAtMs).toISOString();
      } else {
        endsAtIso = new Date(minEndsAtMs).toISOString();
      }

      const created = await this.repository.insertShowtime(
        {
          movie_id: movie.id,
          cinema_id: auditorium.cinema_id,
          auditorium_id: auditorium.id,
          starts_at: new Date(startsAtMs).toISOString(),
          ends_at: endsAtIso,
          format: input.format,
          ...(input.subtitleType ? { subtitle_type: input.subtitleType } : {}),
          state: input.state ?? 'draft',
        },
        trx,
      );

      return toShowtimeDto(created);
    });
  }

  public async updateShowtime(
    showtimeId: string,
    patch: UpdateShowtimeInput,
    auth: AuthContext | undefined,
  ): Promise<ShowtimeDto> {
    return withTransaction(async (trx) => {
      const existing = await this.repository.findShowtimeById(showtimeId, { forUpdate: true }, trx);
      if (!existing) {
        throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
      }

      assertCinemaScope(auth, existing.cinema_id, SHOWTIME_WRITE_ROLES);

      const hasScheduleOrFormatEdit =
        patch.startsAt !== undefined || patch.endsAt !== undefined || patch.format !== undefined;

      if (
        hasScheduleOrFormatEdit &&
        (existing.state === 'started' ||
          existing.state === 'completed' ||
          existing.state === 'cancelled')
      ) {
        throw new AppError(
          422,
          'INVALID_SHOWTIME_EDIT',
          `Cannot modify schedule or format for a showtime in state '${existing.state}'.`,
        );
      }

      if (patch.state !== undefined && patch.state !== existing.state) {
        const allowedNext = VALID_SHOWTIME_TRANSITIONS[existing.state];
        if (!allowedNext.includes(patch.state)) {
          throw new AppError(
            422,
            'INVALID_STATE_TRANSITION',
            `Cannot transition showtime from '${existing.state}' to '${patch.state}'.`,
          );
        }
      }

      const isUnsafeStateChange =
        patch.state !== undefined &&
        patch.state !== existing.state &&
        (patch.state === 'cancelled' || patch.state === 'draft');

      if (hasScheduleOrFormatEdit || isUnsafeStateChange) {
        const hasReservations = await this.repository.hasActiveReservations(showtimeId, trx);
        if (hasReservations) {
          throw new AppError(
            409,
            'SHOWTIME_HAS_ACTIVE_RESERVATIONS',
            'Showtime has active seat holds, allocations, or bookings and cannot be rescheduled, reformatted, or cancelled.',
          );
        }
      }

      if (patch.format !== undefined && patch.format !== existing.format) {
        const auditorium = await this.repository.findAuditoriumById(existing.auditorium_id, trx);
        if (!auditorium || !auditorium.supported_formats.includes(patch.format)) {
          throw new AppError(
            422,
            'UNSUPPORTED_FORMAT',
            `Auditorium does not support format ${patch.format}.`,
          );
        }
      }

      const updatePayload: {
        starts_at?: string;
        ends_at?: string;
        format?: UpdateShowtimeInput['format'];
        subtitle_type?: UpdateShowtimeInput['subtitleType'];
        state?: UpdateShowtimeInput['state'];
      } = {};
      if (patch.subtitleType !== undefined) {
        updatePayload.subtitle_type = patch.subtitleType;
      }

      if (patch.startsAt !== undefined || patch.endsAt !== undefined) {
        const movie = await this.repository.findMovieById(existing.movie_id, trx);
        if (!movie) {
          throw new AppError(404, 'MOVIE_NOT_FOUND', 'Movie was not found.');
        }

        const nextStartsAtMs =
          patch.startsAt !== undefined
            ? Date.parse(patch.startsAt)
            : new Date(existing.starts_at).getTime();

        let nextEndsAtMs: number;
        if (patch.endsAt !== undefined) {
          nextEndsAtMs = Date.parse(patch.endsAt);
        } else if (patch.startsAt !== undefined) {
          nextEndsAtMs = nextStartsAtMs + movie.duration_min * 60_000;
        } else {
          nextEndsAtMs = new Date(existing.ends_at).getTime();
        }

        if (nextEndsAtMs <= nextStartsAtMs) {
          throw new AppError(422, 'INVALID_TIME_RANGE', 'endsAt must be strictly after startsAt.');
        }
        if (nextEndsAtMs < nextStartsAtMs + movie.duration_min * 60_000) {
          throw new AppError(
            422,
            'INVALID_TIME_RANGE',
            'endsAt must cover the full movie duration.',
          );
        }

        updatePayload.starts_at = new Date(nextStartsAtMs).toISOString();
        updatePayload.ends_at = new Date(nextEndsAtMs).toISOString();
      }

      if (patch.format !== undefined) {
        updatePayload.format = patch.format;
      }

      if (patch.state !== undefined) {
        updatePayload.state = patch.state;
      }

      if (Object.keys(updatePayload).length === 0) {
        return toShowtimeDto(existing);
      }

      const updated = await this.repository.updateShowtime(showtimeId, updatePayload, trx);
      return toShowtimeDto(updated);
    });
  }

  public async transitionShowtimeState(
    showtimeId: string,
    targetState: ShowtimeState,
    auth: AuthContext | undefined,
  ): Promise<ShowtimeDto> {
    return this.updateShowtime(showtimeId, { state: targetState }, auth);
  }

  public async cancelShowtime(
    showtimeId: string,
    auth: AuthContext | undefined,
  ): Promise<ShowtimeDto> {
    return this.updateShowtime(showtimeId, { state: 'cancelled' }, auth);
  }
}
