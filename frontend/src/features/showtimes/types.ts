export const SHOWTIME_FORMATS = ['2D', '3D', 'IMAX'] as const;
export type ShowtimeFormat = (typeof SHOWTIME_FORMATS)[number];

export const SUBTITLE_TYPES = ['subtitled', 'dubbed', 'original'] as const;
export type SubtitleType = (typeof SUBTITLE_TYPES)[number];

export const SHOWTIME_STATES = [
  'draft',
  'on_sale',
  'sales_paused',
  'started',
  'completed',
  'cancelled',
] as const;
export type ShowtimeState = (typeof SHOWTIME_STATES)[number];

export const SEAT_TYPES = ['standard', 'vip', 'couple'] as const;
export type SeatType = (typeof SEAT_TYPES)[number];

export interface ShowtimeDto {
  id: string;
  movieId: string;
  cinemaId: string;
  auditoriumId: string;
  startsAt: string;
  endsAt: string;
  format: ShowtimeFormat;
  subtitleType: SubtitleType | null;
  state: ShowtimeState;
  availableSeatsCount?: number;
  isSoldOut?: boolean;
  movieTitle?: string;
  cinemaName?: string;
  auditoriumName?: string;
  minPriceVnd?: number | null;
}

export interface ListShowtimesQuery {
  movieId?: string;
  cinemaId?: string;
  auditoriumId?: string;
  date?: string;
  format?: ShowtimeFormat;
  state?: ShowtimeState;
  page?: number;
  pageSize?: number;
}

export interface CreateShowtimeInput {
  movieId: string;
  cinemaId?: string;
  auditoriumId: string;
  startsAt: string;
  endsAt?: string;
  format: ShowtimeFormat;
  subtitleType?: SubtitleType;
  state?: 'draft' | 'on_sale';
}

export interface UpdateShowtimeInput {
  startsAt?: string;
  endsAt?: string;
  format?: ShowtimeFormat;
  subtitleType?: SubtitleType;
  state?: ShowtimeState;
}

export interface TicketPriceDto {
  id: string;
  showtimeId: string;
  seatType: SeatType;
  amountVnd: number;
}

export interface UpsertTicketPriceItemInput {
  seatType: SeatType;
  amountVnd: number;
}

export interface UpsertTicketPricesInput {
  prices: UpsertTicketPriceItemInput[];
}

export interface SeatQuoteItemDto {
  seatId: string;
  seatType: SeatType;
  unitPriceVnd: number;
}

export interface SeatQuoteDto {
  showtimeId: string;
  currency: 'VND';
  totalVnd: number;
  items: SeatQuoteItemDto[];
}

export interface MovieOption {
  id: string;
  title: string;
  durationMin: number;
  ageRating: string;
  posterUrl?: string | null;
  status: string;
}

export interface CinemaOption {
  id: string;
  name: string;
  address: string;
  city: string;
  status: string;
}

export interface AuditoriumOption {
  id: string;
  cinemaId: string;
  name: string;
  totalSeats: number;
  supportedFormats: ShowtimeFormat[];
  status: string;
}

