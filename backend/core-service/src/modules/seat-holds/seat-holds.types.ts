export type SeatHoldStatus = 'active' | 'confirmed' | 'released' | 'expired';

export type SeatType = 'standard' | 'vip' | 'couple';

export type ShowtimeState =
  | 'draft'
  | 'on_sale'
  | 'sales_paused'
  | 'started'
  | 'completed'
  | 'cancelled';

export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'payment_failed'
  | 'expired'
  | 'cancellation_pending'
  | 'cancelled';

export interface SeatHoldDto {
  id: string;
  showtimeId: string;
  seatIds: string[];
  status: SeatHoldStatus;
  expiresAt: string;
  totalVnd: number;
}

export interface SeatHoldConfirmationDto extends SeatHoldDto {
  bookingId: string;
  status: 'confirmed';
}

export interface CreateSeatHoldInput {
  ownerRef: string;
  idempotencyKey: string;
  showtimeId: string;
  seatIds: string[];
}

export interface CreateSeatHoldResult {
  hold: SeatHoldDto;
  created: boolean;
}

export interface ConfirmSeatHoldForBookingInput {
  holdGroupId: string;
  bookingId: string;
  ownerRef?: string;
  isService?: boolean;
}

export interface ExpiredSeatHoldCleanupResult {
  expiredGroupCount: number;
  expiredHoldCount: number;
}

export interface ShowtimeRow {
  id: string;
  auditorium_id: string;
  state: ShowtimeState;
  starts_at: Date | string;
}

export interface SeatRow {
  id: string;
  auditorium_id: string;
  seat_type: SeatType;
  couple_pair_id: string | null;
  is_active: boolean;
}

export interface CouplePairMemberRow {
  id: string;
  couple_pair_id: string;
  is_active: boolean;
}

export interface SeatHoldGroupRow {
  id: string;
  showtime_id: string;
  owner_ref: string;
  status: SeatHoldStatus;
  idempotency_key: string | null;
  payload_hash: string | null;
  expires_at: Date | string;
  released_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  is_db_expired: boolean;
}

export interface SeatHoldRow {
  id: string;
  hold_group_id: string;
  showtime_id: string;
  auditorium_id: string;
  seat_id: string;
  status: SeatHoldStatus;
  expires_at: Date | string;
}

export interface TicketPriceRow {
  seat_type: SeatType;
  amount_vnd: string | number;
}

export interface BookingRow {
  id: string;
  hold_group_id: string;
  user_id: string | null;
  guest_token_hash: string | null;
  status: BookingStatus;
}

export interface SeatAllocationRow {
  id: string;
  showtime_id: string;
  seat_id: string;
  booking_id: string;
  hold_group_id: string | null;
  status: 'active' | 'cancelled';
}
