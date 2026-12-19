import { apiFetch } from '@/lib/api/client';
import type {
  AuditoriumOption,
  CinemaOption,
  CreateShowtimeInput,
  ListShowtimesQuery,
  MovieOption,
  SeatQuoteDto,
  ShowtimeDto,
  ShowtimeState,
  TicketPriceDto,
  UpdateShowtimeInput,
  UpsertTicketPricesInput,
} from '@/features/showtimes/types';

function buildQueryString(query: ListShowtimesQuery): string {
  const params = new URLSearchParams();
  if (query.movieId) params.set('movieId', query.movieId);
  if (query.cinemaId) params.set('cinemaId', query.cinemaId);
  if (query.auditoriumId) params.set('auditoriumId', query.auditoriumId);
  if (query.date) params.set('date', query.date);
  if (query.format) params.set('format', query.format);
  if (query.state) params.set('state', query.state);
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export const showtimesApi = {
  async listShowtimes(query: ListShowtimesQuery = {}) {
    return apiFetch<ShowtimeDto[]>(`/showtimes${buildQueryString(query)}`);
  },

  async getShowtimeById(showtimeId: string) {
    return apiFetch<ShowtimeDto>(`/showtimes/${encodeURIComponent(showtimeId)}`);
  },

  async createShowtime(input: CreateShowtimeInput) {
    return apiFetch<ShowtimeDto>('/showtimes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateShowtime(showtimeId: string, input: UpdateShowtimeInput) {
    return apiFetch<ShowtimeDto>(`/showtimes/${encodeURIComponent(showtimeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async transitionShowtimeState(showtimeId: string, state: ShowtimeState) {
    return apiFetch<ShowtimeDto>(`/showtimes/${encodeURIComponent(showtimeId)}/state`, {
      method: 'PATCH',
      body: JSON.stringify({ state }),
    });
  },

  async cancelShowtime(showtimeId: string, reason?: string) {
    return apiFetch<ShowtimeDto>(`/showtimes/${encodeURIComponent(showtimeId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    });
  },

  async getShowtimePrices(showtimeId: string) {
    return apiFetch<TicketPriceDto[]>(`/showtimes/${encodeURIComponent(showtimeId)}/prices`);
  },

  async upsertShowtimePrices(showtimeId: string, input: UpsertTicketPricesInput) {
    return apiFetch<TicketPriceDto[]>(`/showtimes/${encodeURIComponent(showtimeId)}/prices`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async quoteSeats(showtimeId: string, seatIds: string[]) {
    return apiFetch<SeatQuoteDto>(`/showtimes/${encodeURIComponent(showtimeId)}/quote`, {
      method: 'POST',
      body: JSON.stringify({ seatIds }),
    });
  },

  async listMovies() {
    return apiFetch<MovieOption[]>('/movies?pageSize=100');
  },

  async listCinemas() {
    return apiFetch<CinemaOption[]>('/cinemas?pageSize=100');
  },

  async listAuditoriumsByCinema(cinemaId: string) {
    return apiFetch<AuditoriumOption[]>(`/cinemas/${encodeURIComponent(cinemaId)}/auditoriums`);
  },
};

