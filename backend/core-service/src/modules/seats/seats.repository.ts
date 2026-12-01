import type { Knex } from 'knex';
import { getDb } from '../../config/database.js';
import type { SeatType } from '../pricing/pricing.types.js';

export interface ShowtimeAuditoriumRow {
  id: string;
  auditorium_id: string;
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

export class SeatsRepository {
  private getClient(trx?: Knex.Transaction): Knex {
    return trx ?? getDb();
  }

  public async findShowtimeAuditorium(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<ShowtimeAuditoriumRow | null> {
    const db = this.getClient(trx);
    const row = await db<ShowtimeAuditoriumRow>('core.showtimes')
      .select('id', 'auditorium_id')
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
