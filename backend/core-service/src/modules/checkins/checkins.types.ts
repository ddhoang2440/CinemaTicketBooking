export interface TicketCheckinLookupRow {
  ticket_id: string;
  booking_id: string;
  booking_code: string;
  booking_status: string;
  customer_name: string;
  customer_email: string;
  showtime_id: string;
  showtime_starts_at: Date | string;
  showtime_state: string;
  cinema_id: string;
  cinema_name: string;
  auditorium_name: string;
  movie_title: string;
  seat_id: string;
  row_label: string;
  seat_number: number;
  seat_type: string;
  ticket_status: string;
  checkin_id: string | null;
  checked_in_at: Date | string | null;
}

export interface ShowtimeSummaryRow {
  id: string;
  cinema_id: string;
  cinema_name: string;
  auditorium_name: string;
  movie_title: string;
  starts_at: Date | string;
  state: string;
}

export interface CheckinVerificationResult {
  ticketId: string;
  valid: boolean;
  reason: string;
  bookingCode?: string;
  customerName?: string;
  seatLabel?: string;
  seatType?: string;
  movieTitle?: string;
  checkedInAt?: string | null;
}

export interface CheckinRecordResult {
  ticketId: string;
  checkedInAt: string;
  bookingCode: string;
  customerName: string;
  seatLabel: string;
  movieTitle: string;
}

export interface ShowtimeAttendeeItem {
  ticketId: string;
  bookingCode: string;
  customerName: string;
  customerEmail: string;
  seatLabel: string;
  seatType: string;
  ticketStatus: string;
  checkedInAt: string | null;
}

export interface StaffActor {
  userId: string;
  roles: string[];
  cinemaId?: string | null;
}
