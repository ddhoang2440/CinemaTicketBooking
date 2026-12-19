import type { SeatType } from '@/features/showtimes/types';

export type SeatAvailabilityStatus = 'available' | 'held' | 'sold' | 'unavailable';

export interface SeatStateDto {
  id: string;
  row: string;
  number: number;
  type: SeatType;
  status: SeatAvailabilityStatus;
  priceVnd: number;
  couplePairId: string | null;
}

export type SeatHoldStatus = 'active' | 'confirmed' | 'released' | 'expired';

export interface SeatHoldDto {
  id: string;
  showtimeId: string;
  seatIds: string[];
  status: SeatHoldStatus;
  expiresAt: string;
  totalVnd: number;
}

