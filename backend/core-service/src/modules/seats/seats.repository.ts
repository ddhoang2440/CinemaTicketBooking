import type { Knex } from 'knex';
import { getDb } from '../../config/database.js';
import type { SeatType } from './seats.validators.js';

export interface SeatRecord {
  id: string;
  auditorium_id: string;
  row_label: string;
  seat_number: number;
  seat_type: SeatType;
  couple_pair_id: string | null;
  is_active: boolean;
}

export interface ShowtimeAuditoriumRow {
  id: string;
  auditorium_id: string;
  state?: string;
}

export interface SeatAvailabilityRow {
  id: string;
  row_label: string;
  seat_number: number;
  seat_type: SeatType;
  couple_pair_id: string | null;
  is_active: boolean;
  amount_vnd: string | number | null;
  is_sold: boolean;
  is_held: boolean;
}

export interface SeatMapItemDto {
  seatId: string;
  row: string;
  number: number;
  seatType: SeatType;
  couplePairId: string | null;
  isActive: boolean;
}

export interface ISeatsRepository {
  auditoriumExists(auditoriumId: string): Promise<boolean>;
  findByAuditoriumId(auditoriumId: string): Promise<SeatRecord[]>;
  findShowtimeAuditorium?(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<ShowtimeAuditoriumRow | null>;
  findShowtimeSeats?(
    showtimeId: string,
    auditoriumId: string,
    trx?: Knex.Transaction,
  ): Promise<SeatAvailabilityRow[]>;
}

export function mapSeatRecordToDto(row: SeatRecord): SeatMapItemDto {
  return {
    seatId: row.id,
    row: row.row_label,
    number: row.seat_number,
    seatType: row.seat_type,
    couplePairId: row.couple_pair_id,
    isActive: row.is_active,
  };
}

export class SeatsRepository implements ISeatsRepository {
  private readonly dbProvider: () => Knex;

  constructor(db?: Knex) {
    this.dbProvider = db ? () => db : getDb;
  }

  private get db(): Knex {
    return this.dbProvider();
  }

  private getClient(trx?: Knex.Transaction): Knex {
    return trx ?? this.dbProvider();
  }

  async auditoriumExists(auditoriumId: string): Promise<boolean> {
    const row = await this.db('core.auditoriums').select('id').where({ id: auditoriumId }).first();
    return Boolean(row);
  }

  async findByAuditoriumId(auditoriumId: string): Promise<SeatRecord[]> {
    const rows = (await this.db<SeatRecord>('core.seats')
      .select(
        'id',
        'auditorium_id',
        'row_label',
        'seat_number',
        'seat_type',
        'couple_pair_id',
        'is_active',
      )
      .where({ auditorium_id: auditoriumId })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')) as SeatRecord[];

    return rows;
  }

  public async findShowtimeAuditorium(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<ShowtimeAuditoriumRow | null> {
    const db = this.getClient(trx);
    const row = await db<ShowtimeAuditoriumRow>('core.showtimes')
      .select('id', 'auditorium_id', 'state')
      .where('id', showtimeId)
      .first();
    return row ?? null;
  }

  public async findShowtimeSeats(
    showtimeId: string,
    auditoriumId: string,
    trx?: Knex.Transaction,
  ): Promise<SeatAvailabilityRow[]> {
    const db = this.getClient(trx);
    const result = await db.raw<{ rows: SeatAvailabilityRow[] }>(
      `
      SELECT
        s.id,
        s.row_label,
        s.seat_number,
        s.seat_type,
        s.couple_pair_id,
        s.is_active,
        tp.amount_vnd,
        (sa.id IS NOT NULL) AS is_sold,
        (sh.id IS NOT NULL) AS is_held
      FROM core.seats s
      LEFT JOIN core.ticket_prices tp
        ON tp.showtime_id = ?
       AND tp.seat_type = s.seat_type
      LEFT JOIN core.seat_allocations sa
        ON sa.showtime_id = ?
       AND sa.seat_id = s.id
       AND sa.status = 'active'
      LEFT JOIN core.seat_holds sh
        ON sh.showtime_id = ?
       AND sh.seat_id = s.id
       AND sh.status = 'active'
       AND sh.expires_at > transaction_timestamp()
      WHERE s.auditorium_id = ?
      ORDER BY s.row_label ASC, s.seat_number ASC
      `,
      [showtimeId, showtimeId, showtimeId, auditoriumId],
    );

    return result.rows;
  }
}
