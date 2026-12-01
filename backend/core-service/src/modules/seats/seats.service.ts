import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { toSafeVndInt } from '../pricing/pricing.repository.js';
import { SeatsRepository, type SeatAvailabilityRow } from './seats.repository.js';
import type { SeatAvailabilityStatus, SeatStateDto } from './seats.types.js';

function deriveSeatStatus(row: SeatAvailabilityRow): SeatAvailabilityStatus {
  if (row.is_sold) {
    return 'sold';
  }
  if (row.is_held) {
    return 'held';
  }
  if (!row.is_active) {
    return 'unavailable';
  }
  return 'available';
}

function toSeatStateDto(row: SeatAvailabilityRow): SeatStateDto {
  return {
    id: row.id,
    row: row.row_label,
    number: row.seat_number,
    type: row.seat_type,
    status: deriveSeatStatus(row),
    priceVnd: row.amount_vnd !== null ? toSafeVndInt(row.amount_vnd) : 0,
    couplePairId: row.couple_pair_id ?? null,
  };
}

export class SeatsService {
  private readonly repository: SeatsRepository;

  constructor(repository: SeatsRepository = new SeatsRepository()) {
    this.repository = repository;
  }

  public async getShowtimeSeats(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<SeatStateDto[]> {
    const showtime = await this.repository.findShowtimeAuditorium(showtimeId, trx);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
    }

    const rows = await this.repository.findShowtimeSeats(
      showtime.id,
      showtime.auditorium_id,
      trx,
    );
    return rows.map(toSeatStateDto);
  }
}
