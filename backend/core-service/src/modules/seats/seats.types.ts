import type { VndAmount } from '@cinema/shared-types';
import type { SeatType } from '../pricing/pricing.types.js';

export type SeatAvailabilityStatus = 'available' | 'held' | 'sold' | 'unavailable';

export interface SeatStateDto {
  id: string;
  row: string;
  number: number;
  type: SeatType;
  status: SeatAvailabilityStatus;
  priceVnd: VndAmount;
  couplePairId: string | null;
}
