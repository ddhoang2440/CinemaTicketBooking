import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { assertCinemaScope, type AuthContext } from '../../common/middleware/auth.js';
import { uuidSchema } from '../../common/validators/index.js';
import { withTransaction } from '../../config/database.js';
import { PricingRepository, toSafeVndInt, type TicketPriceRow } from './pricing.repository.js';
import {
  PRICING_WRITE_ROLES,
  type SeatQuoteDto,
  type SeatQuoteItemDto,
  type SeatType,
  type TicketPriceDto,
  type UpsertTicketPriceItemInput,
} from './pricing.types.js';

function toTicketPriceDto(row: TicketPriceRow): TicketPriceDto {
  return {
    id: row.id,
    showtimeId: row.showtime_id,
    seatType: row.seat_type,
    amountVnd: toSafeVndInt(row.amount_vnd),
  };
}

export class PricingService {
  private readonly repository: PricingRepository;

  constructor(repository: PricingRepository = new PricingRepository()) {
    this.repository = repository;
  }

  public async getShowtimePrices(
    showtimeId: string,
    trx?: Knex.Transaction,
  ): Promise<TicketPriceDto[]> {
    const showtime = await this.repository.findShowtimeContext(showtimeId, trx);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
    }

    const rows = await this.repository.findPricesByShowtime(showtimeId, trx);
    return rows.map(toTicketPriceDto);
  }

  public async upsertShowtimePrices(
    showtimeId: string,
    prices: UpsertTicketPriceItemInput[],
    auth: AuthContext | undefined,
  ): Promise<TicketPriceDto[]> {
    return withTransaction(async (trx) => {
      const showtime = await this.repository.findShowtimeContext(showtimeId, trx);
      if (!showtime) {
        throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
      }

      assertCinemaScope(auth, showtime.cinema_id, PRICING_WRITE_ROLES);

      await this.repository.upsertPrices(showtimeId, prices, trx);
      const rows = await this.repository.findPricesByShowtime(showtimeId, trx);
      return rows.map(toTicketPriceDto);
    });
  }

  public async calculateSeatQuote(
    showtimeId: string,
    seatIds: string[],
    trx?: Knex.Transaction,
  ): Promise<SeatQuoteDto> {
    if (!uuidSchema.safeParse(showtimeId).success) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Invalid showtimeId.');
    }
    const normalizedShowtimeId = showtimeId.toLowerCase();
    if (seatIds.length < 1 || seatIds.length > 8) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Between 1 and 8 seats must be selected.');
    }
    const normalizedSeatIds: string[] = [];
    for (const seatId of seatIds) {
      if (!uuidSchema.safeParse(seatId).success) {
        throw new AppError(422, 'VALIDATION_ERROR', 'All seatIds must be valid UUIDs.');
      }
      normalizedSeatIds.push(seatId.toLowerCase());
    }
    if (new Set(normalizedSeatIds).size !== normalizedSeatIds.length) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Duplicate seatIds are not allowed.');
    }

    const showtime = await this.repository.findShowtimeContext(normalizedShowtimeId, trx);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
    }

    const seats = await this.repository.findSeatsByIds(normalizedSeatIds, trx);
    const seatById = new Map(seats.map((seat) => [seat.id.toLowerCase(), seat]));

    for (const seatId of normalizedSeatIds) {
      const seat = seatById.get(seatId);
      if (!seat) {
        throw new AppError(404, 'SEAT_NOT_FOUND', 'One or more selected seats were not found.');
      }
      if (seat.auditorium_id !== showtime.auditorium_id) {
        throw new AppError(
          422,
          'SEAT_AUDITORIUM_MISMATCH',
          'Selected seat does not belong to the showtime auditorium.',
        );
      }
      if (!seat.is_active) {
        throw new AppError(422, 'SEAT_INACTIVE', 'One or more selected seats are inactive.');
      }
    }

    const priceRows = await this.repository.findPricesByShowtime(normalizedShowtimeId, trx);
    const priceByType = new Map<SeatType, number>();
    for (const row of priceRows) {
      priceByType.set(row.seat_type, toSafeVndInt(row.amount_vnd));
    }

    let totalVnd = 0;
    const items: SeatQuoteItemDto[] = [];

    for (const seatId of normalizedSeatIds) {
      const seat = seatById.get(seatId)!;
      const unitPriceVnd = priceByType.get(seat.seat_type);
      if (unitPriceVnd === undefined) {
        throw new AppError(
          422,
          'PRICE_NOT_CONFIGURED',
          `Ticket price is not configured for seat type '${seat.seat_type}'.`,
        );
      }

      const nextTotal = totalVnd + unitPriceVnd;
      if (!Number.isSafeInteger(nextTotal)) {
        throw new AppError(500, 'INVALID_MONETARY_AMOUNT', 'Quote total exceeds safe integer VND.');
      }
      totalVnd = nextTotal;

      items.push({
        seatId: seat.id,
        seatType: seat.seat_type,
        unitPriceVnd,
      });
    }

    return {
      showtimeId: normalizedShowtimeId,
      currency: 'VND',
      totalVnd,
      items,
    };
  }
}

const defaultPricingService = new PricingService();

export function getShowtimePrices(
  showtimeId: string,
  trx?: Knex.Transaction,
): Promise<TicketPriceDto[]> {
  return defaultPricingService.getShowtimePrices(showtimeId, trx);
}

export function upsertShowtimePrices(
  showtimeId: string,
  prices: UpsertTicketPriceItemInput[],
  auth: AuthContext | undefined,
): Promise<TicketPriceDto[]> {
  return defaultPricingService.upsertShowtimePrices(showtimeId, prices, auth);
}

export function calculateSeatQuote(
  showtimeId: string,
  seatIds: string[],
  trx?: Knex.Transaction,
): Promise<SeatQuoteDto> {
  return defaultPricingService.calculateSeatQuote(showtimeId, seatIds, trx);
}
