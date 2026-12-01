import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { throwMappedPgError } from '../../common/errors/pgErrors.js';
import { getDb } from '../../config/database.js';
import type { SeatType, UpsertTicketPriceItemInput } from './pricing.types.js';

export interface ShowtimePricingContextRow {
  id: string;
  cinema_id: string;
  auditorium_id: string;
  state: string;
}

export interface TicketPriceRow {
  id: string;
  showtime_id: string;
  seat_type: SeatType;
  amount_vnd: string | number;
}

export interface SeatPricingRow {
  id: string;
  auditorium_id: string;
  seat_type: SeatType;
  is_active: boolean;
}

export function toSafeVndInt(raw: string | number): number {
  if (typeof raw === 'string' && !/^\d+$/.test(raw.trim())) {
    throw new AppError(500, 'INVALID_MONETARY_AMOUNT', 'Stored monetary amount is invalid.');
  }
  const value = typeof raw === 'number' ? raw : Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError(500, 'INVALID_MONETARY_AMOUNT', 'Stored monetary amount is invalid.');
  }
  return value;
}

export class PricingRepository {
  private getClient(trx?: Knex.Transaction): Knex {
    return trx ?? getDb();
  }

  public async findShowtimeContext(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<ShowtimePricingContextRow | null> {
    const db = this.getClient(trx);
    const row = await db<ShowtimePricingContextRow>('core.showtimes')
      .select('id', 'cinema_id', 'auditorium_id', 'state')
      .where('id', showtimeId)
      .first();
    return row ?? null;
  }

  public async findPricesByShowtime(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<TicketPriceRow[]> {
    const db = this.getClient(trx);
    return db<TicketPriceRow>('core.ticket_prices')
      .select('id', 'showtime_id', 'seat_type', 'amount_vnd')
      .where('showtime_id', showtimeId)
      .orderBy('seat_type', 'asc');
  }

  public async upsertPrices(
    showtimeId: string,
    prices: UpsertTicketPriceItemInput[],
    trx: Knex.Transaction,
  ): Promise<void> {
    try {
      const rows = prices.map((item) => ({
        showtime_id: showtimeId,
        seat_type: item.seatType,
        amount_vnd: String(item.amountVnd),
      }));

      await trx('core.ticket_prices')
        .insert(rows)
        .onConflict(['showtime_id', 'seat_type'])
        .merge({
          amount_vnd: trx.raw('excluded.amount_vnd'),
          updated_at: trx.fn.now(),
        });
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  public async findSeatsByIds(
    seatIds: string[],
    trx?: Knex.Transaction,
  ): Promise<SeatPricingRow[]> {
    if (seatIds.length === 0) {
      return [];
    }
    const db = this.getClient(trx);
    return db<SeatPricingRow>('core.seats')
      .select('id', 'auditorium_id', 'seat_type', 'is_active')
      .whereIn('id', seatIds);
  }
}
