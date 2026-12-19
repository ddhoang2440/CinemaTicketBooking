import { apiFetch } from '@/lib/api/client';

/**
 * Core-service calls used by checkout, booking result, ticket history and ticket detail.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'payment_failed'
  | 'expired'
  | 'cancellation_pending'
  | 'cancelled';

export type TicketStatus = 'valid' | 'used' | 'cancelled';

export interface BookingSummary {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  totalVnd: number;
  createdAt: string;
  expiresAt: string;
  showtime: { id: string; startsAt: string; endsAt: string; format: string };
  movie: { id: string; title: string; posterUrl: string | null };
  cinema: { id: string; name: string };
  auditorium: { id: string; name: string };
  seats: { seatId: string; label: string }[];
  ticketCount: number;
  ticketStatuses: TicketStatus[];
}

export interface BookingDetail extends Omit<BookingSummary, 'seats'> {
  contact: { fullName: string; email: string; phone: string | null };
  seats: { seatId: string; label: string; seatType: string; unitPriceVnd: number }[];
  concessions: { concessionId: string; name: string; quantity: number; unitPriceVnd: number }[];
  tickets: {
    id: string;
    seatId: string;
    seatLabel: string;
    status: TicketStatus;
    qrCode: string | null;
  }[];
  payment: {
    paymentId: string;
    method: 'mock';
    status: string;
    amountVnd: number;
    processedAt: string | null;
  } | null;
  cancellable: boolean;
}

export interface Concession {
  id: string;
  name: string;
  unitPriceVnd: number;
  isAvailable: boolean;
}

export interface SeatHold {
  id: string;
  showtimeId: string;
  seatIds: string[];
  status: string;
  expiresAt: string;
  totalVnd: number;
}

export interface ShowtimeInfo {
  id: string;
  startsAt: string;
  format?: string;
  movieTitle?: string;
  cinemaName?: string;
  auditoriumName?: string;
}

export interface SeatMapItem {
  id: string;
  row: string;
  number: number;
}

export interface Profile {
  fullName?: string;
  email?: string;
  phone?: string | null;
}

export interface CreateBookingInput {
  holdGroupId: string;
  contact: { fullName: string; email: string; phone?: string };
  concessions: { concessionId: string; quantity: number }[];
}

export async function fetchProfile(): Promise<Profile> {
  const res = await apiFetch<{ user?: Profile }>('/users/me');
  return res.data.user ?? {};
}

export async function fetchHold(holdId: string): Promise<SeatHold> {
  return (await apiFetch<SeatHold>(`/seat-holds/${holdId}`)).data;
}

export async function fetchShowtime(showtimeId: string): Promise<ShowtimeInfo> {
  return (await apiFetch<ShowtimeInfo>(`/showtimes/${showtimeId}`)).data;
}

export async function fetchShowtimeSeats(showtimeId: string): Promise<SeatMapItem[]> {
  return (await apiFetch<SeatMapItem[]>(`/showtimes/${showtimeId}/seats`)).data;
}

export async function fetchConcessions(): Promise<Concession[]> {
  return (await apiFetch<Concession[]>('/concessions')).data;
}

export async function createBooking(
  input: CreateBookingInput,
  idempotencyKey: string,
): Promise<{ id: string; totalVnd: number }> {
  const res = await apiFetch<{ id: string; totalVnd: number }>('/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function fetchBooking(bookingId: string): Promise<BookingDetail> {
  return (await apiFetch<BookingDetail>(`/bookings/${bookingId}`)).data;
}

export async function fetchMyBookings(): Promise<BookingSummary[]> {
  return (await apiFetch<BookingSummary[]>('/bookings/me')).data;
}

export async function cancelBooking(bookingId: string): Promise<void> {
  await apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST' });
}
