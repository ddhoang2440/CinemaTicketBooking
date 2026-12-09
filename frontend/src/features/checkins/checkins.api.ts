import { apiFetch } from '@/lib/api/client';

export interface CinemaOption {
  id: string;
  name: string;
  city?: string;
}

export interface ShowtimeOption {
  id: string;
  cinemaId: string;
  movieTitle: string;
  auditoriumName: string;
  startsAt: string;
  state: string;
}

export interface CheckinVerificationResponse {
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

export interface CheckinConfirmResponse {
  ticketId: string;
  checkedInAt: string;
  bookingCode: string;
  customerName: string;
  seatLabel: string;
  movieTitle: string;
}

export interface ShowtimeAttendee {
  ticketId: string;
  bookingCode: string;
  customerName: string;
  customerEmail: string;
  seatLabel: string;
  seatType: string;
  ticketStatus: string;
  checkedInAt: string | null;
}

export interface ShowtimeAttendeesResponse {
  showtime: {
    id: string;
    cinema_id: string;
    cinema_name: string;
    auditorium_name: string;
    movie_title: string;
    starts_at: string;
    state: string;
  };
  attendees: ShowtimeAttendee[];
}

export async function fetchCinemas(): Promise<CinemaOption[]> {
  const res = await apiFetch<CinemaOption[]>('/cinemas?pageSize=100');
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchShowtimesByCinema(cinemaId: string): Promise<ShowtimeOption[]> {
  const res = await apiFetch<
    Array<{
      id: string;
      cinemaId?: string;
      cinema_id?: string;
      movieTitle?: string;
      movie?: { title?: string };
      auditoriumName?: string;
      auditorium?: { name?: string };
      startsAt?: string;
      starts_at?: string;
      state: string;
    }>
  >(`/showtimes?cinemaId=${encodeURIComponent(cinemaId)}&pageSize=100`);

  const items = Array.isArray(res.data) ? res.data : [];
  return items.map((item) => ({
    id: item.id,
    cinemaId: item.cinemaId ?? item.cinema_id ?? cinemaId,
    movieTitle: item.movieTitle ?? item.movie?.title ?? 'Phim chưa rõ',
    auditoriumName: item.auditoriumName ?? item.auditorium?.name ?? 'Phòng chiếu',
    startsAt: item.startsAt ?? item.starts_at ?? '',
    state: item.state,
  }));
}

export async function verifyQrTicket(payload: {
  qrCode: string;
  showtimeId: string;
}): Promise<CheckinVerificationResponse> {
  const res = await apiFetch<CheckinVerificationResponse>('/checkins/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function confirmQrCheckin(payload: {
  qrCode: string;
  showtimeId: string;
}): Promise<CheckinConfirmResponse> {
  const res = await apiFetch<CheckinConfirmResponse>('/checkins', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function fetchShowtimeAttendees(
  showtimeId: string,
): Promise<ShowtimeAttendeesResponse> {
  const res = await apiFetch<ShowtimeAttendeesResponse>(
    `/checkins/showtimes/${encodeURIComponent(showtimeId)}/attendees`,
  );
  return res.data;
}
