import type { PaginationMeta, UtcIsoTimestamp, UserRole } from '@cinema/shared-types';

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

export const SHOWTIME_WRITE_ROLES: readonly UserRole[] = ['staff', 'manager', 'admin'];

export const VALID_SHOWTIME_TRANSITIONS: Record<ShowtimeState, readonly ShowtimeState[]> = {
  draft: ['on_sale', 'cancelled'],
  on_sale: ['sales_paused', 'started', 'cancelled'],
  sales_paused: ['on_sale', 'started', 'cancelled'],
  started: ['completed'],
  completed: [],
  cancelled: [],
};

export interface ShowtimeDto {
  id: string;
  movieId: string;
  cinemaId: string;
  auditoriumId: string;
  startsAt: UtcIsoTimestamp;
  endsAt: UtcIsoTimestamp;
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
  page: number;
  pageSize: number;
}

export interface ListShowtimesResult {
  items: ShowtimeDto[];
  pagination: Omit<PaginationMeta, 'requestId'>;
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
