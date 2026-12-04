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
}
