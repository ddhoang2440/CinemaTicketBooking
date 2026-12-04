import type { UserRole, VndAmount } from '@cinema/shared-types';

export const SEAT_TYPES = ['standard', 'vip', 'couple'] as const;
export type SeatType = (typeof SEAT_TYPES)[number];

export const PRICING_WRITE_ROLES: readonly UserRole[] = ['manager', 'admin'];

export interface TicketPriceDto {
  id: string;
  showtimeId: string;
  seatType: SeatType;
  amountVnd: VndAmount;
}

export interface UpsertTicketPriceItemInput {
  seatType: SeatType;
  amountVnd: VndAmount;
}

export interface UpsertTicketPricesInput {
  prices: UpsertTicketPriceItemInput[];
}

export interface SeatQuoteItemDto {
  seatId: string;
  seatType: SeatType;
  unitPriceVnd: VndAmount;
}

export interface SeatQuoteDto {
  showtimeId: string;
  currency: 'VND';
  totalVnd: VndAmount;
  items: SeatQuoteItemDto[];
}
