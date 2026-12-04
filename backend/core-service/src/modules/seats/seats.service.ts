import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { toSafeVndInt } from '../pricing/pricing.repository.js';
import {
  SeatsRepository,
  mapSeatRecordToDto,
  type ISeatsRepository,
  type SeatAvailabilityRow,
  type SeatMapItemDto,
  type SeatRecord,
} from './seats.repository.js';
import type { SeatAvailabilityStatus, SeatStateDto } from './seats.types.js';

export interface SeatMapQueryOptions {
  activeOnly?: boolean;
}

/**
 * Pure domain validator enforcing physical seat map and couple-pair integrity (D-15):
 *  - Every seat position (row_label, seat_number) is unique within an auditorium
 *  - seat_number must be positive and row_label non-empty
 *  - couple seats MUST have a non-null couple_pair_id
 *  - non-couple seats MUST have couple_pair_id === null
 *  - every couple_pair_id MUST link exactly 2 physical seats in the same auditorium
 */
export function validateSeatMapIntegrity(seats: SeatRecord[]): void {
  const violations: string[] = [];
  const seenPositions = new Set<string>();
  const couplePairs = new Map<string, SeatRecord[]>();

  for (const seat of seats) {
    if (!seat.row_label || seat.row_label.trim().length === 0) {
      violations.push(`Seat ${seat.id} has an empty row_label.`);
    }

    if (!Number.isInteger(seat.seat_number) || seat.seat_number <= 0) {
      violations.push(`Seat ${seat.id} has invalid seat_number: ${String(seat.seat_number)}.`);
    }

    const posKey = `${seat.auditorium_id}:${seat.row_label}:${seat.seat_number}`;
    if (seenPositions.has(posKey)) {
      violations.push(
        `Duplicate seat position ${seat.row_label}${seat.seat_number} in auditorium ${seat.auditorium_id}.`,
      );
    } else {
      seenPositions.add(posKey);
    }

    if (seat.seat_type === 'couple') {
      if (!seat.couple_pair_id) {
        violations.push(`Couple seat ${seat.id} (${seat.row_label}${seat.seat_number}) is missing couple_pair_id.`);
      } else {
        const list = couplePairs.get(seat.couple_pair_id) ?? [];
        list.push(seat);
        couplePairs.set(seat.couple_pair_id, list);
      }
    } else if (seat.couple_pair_id !== null) {
      violations.push(
        `Non-couple seat ${seat.id} (${seat.seat_type}) must not reference couple_pair_id ${seat.couple_pair_id}.`,
      );
    }
  }

  for (const [pairId, pairedSeats] of couplePairs.entries()) {
    if (pairedSeats.length !== 2) {
      violations.push(
        `Couple pair ${pairId} must link exactly 2 seats (D-15), found ${pairedSeats.length}.`,
      );
      continue;
    }

    const [first, second] = pairedSeats as [SeatRecord, SeatRecord];
    if (first.auditorium_id !== second.auditorium_id) {
      violations.push(
        `Couple pair ${pairId} spans multiple auditoriums (${first.auditorium_id}, ${second.auditorium_id}).`,
      );
    }
  }

  if (violations.length > 0) {
    throw new AppError(
      500,
      'SEAT_MAP_INTEGRITY_ERROR',
      'Auditorium seat map failed couple-pair or position integrity checks.',
      { violations },
    );
  }
}

function deriveSeatStatus(
  row: SeatAvailabilityRow,
  showtimeState?: string,
): SeatAvailabilityStatus {
  if (row.is_sold) {
    return 'sold';
  }
  if (row.is_held) {
    return 'held';
  }
  if (
    !row.is_active ||
    row.amount_vnd === null ||
    (showtimeState !== undefined && showtimeState !== 'on_sale')
  ) {
    return 'unavailable';
  }
  return 'available';
}

function toSeatStateDto(row: SeatAvailabilityRow, showtimeState?: string): SeatStateDto {
  return {
    id: row.id,
    row: row.row_label,
    number: row.seat_number,
    type: row.seat_type,
    status: deriveSeatStatus(row, showtimeState),
    priceVnd: row.amount_vnd !== null ? toSafeVndInt(row.amount_vnd) : 0,
    couplePairId: row.couple_pair_id ?? null,
  };
}

export class SeatsService {
  private readonly repository: ISeatsRepository;

  constructor(repository: ISeatsRepository = new SeatsRepository()) {
    this.repository = repository;
  }

  async getSeatMapByAuditoriumId(
    auditoriumId: string,
    options: SeatMapQueryOptions = {},
  ): Promise<SeatMapItemDto[]> {
    const exists = await this.repository.auditoriumExists(auditoriumId);
    if (!exists) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Auditorium ${auditoriumId} was not found.`);
    }

    const records = await this.repository.findByAuditoriumId(auditoriumId);

    // Always validate full physical seat map integrity (D-15) before serving
    validateSeatMapIntegrity(records);

    const filtered = options.activeOnly ? records.filter((s) => s.is_active) : records;
    return filtered.map(mapSeatRecordToDto);
  }

  public async getShowtimeSeats(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<SeatStateDto[]> {
    if (!this.repository.findShowtimeAuditorium || !this.repository.findShowtimeSeats) {
      throw new Error('SeatsRepository does not implement showtime seat queries.');
    }

    const showtime = await this.repository.findShowtimeAuditorium(showtimeId, trx);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
    }

    const rows = await this.repository.findShowtimeSeats(
      showtime.id,
      showtime.auditorium_id,
      trx,
    );
    const dtos = rows.map((row) => toSeatStateDto(row, showtime.state));
    const blockedCouplePairs = new Set<string>();
    for (const dto of dtos) {
      if (dto.couplePairId && dto.status !== 'available') {
        blockedCouplePairs.add(dto.couplePairId);
      }
    }
    if (blockedCouplePairs.size > 0) {
      for (const dto of dtos) {
        if (dto.couplePairId && dto.status === 'available' && blockedCouplePairs.has(dto.couplePairId)) {
          dto.status = 'unavailable';
        }
      }
    }
    return dtos;
  }
}
