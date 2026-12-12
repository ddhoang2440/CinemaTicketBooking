import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiPaginatedResponse } from '@cinema/shared-types';
import { apiFetch, apiFetchPaginated } from '@/lib/api/client';

export type MovieStatus = 'active' | 'inactive' | 'now_showing' | 'coming_soon' | 'hidden';
export type AgeRating = 'P' | 'C13' | 'C16' | 'C18';
export type ShowtimeFormat = '2D' | '3D' | 'IMAX';
export type MovieFormat = '2D' | '3D' | 'IMAX' | '4DX';
export type MovieSortField = 'releaseDate' | 'title' | 'createdAt' | 'durationMin';

export interface MovieDto {
  id: string;
  title: string;
  synopsis: string | null;
  durationMin: number;
  ageRating: AgeRating;
  posterUrl: string | null;
  backdropUrl?: string | null;
  genre?: string | null;
  director?: string | null;
  cast?: string | null;
  trailerUrl?: string | null;
  formats?: MovieFormat[];
  isHot?: boolean;
  releaseDate: string | null;
  status: MovieStatus;
}

export interface MovieAutocompleteItem {
  id: string;
  title: string;
  posterUrl: string | null;
  ageRating: AgeRating;
  status: MovieStatus;
}

export interface ListMoviesParams {
  q?: string;
  status?: MovieStatus;
  ageRating?: AgeRating;
  genre?: string;
  isHot?: boolean;
  cinemaId?: string;
  date?: string;
  format?: ShowtimeFormat;
  timeFrom?: string;
  timeTo?: string;
  sortBy?: MovieSortField;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface CreateMoviePayload {
  title: string;
  synopsis?: string | null;
  durationMin: number;
  ageRating: AgeRating;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  genre?: string | null;
  director?: string | null;
  cast?: string | null;
  trailerUrl?: string | null;
  formats?: MovieFormat[];
  isHot?: boolean;
  releaseDate?: string | null;
  status: MovieStatus;
}

export type UpdateMoviePayload = Partial<CreateMoviePayload>;

export interface ShowtimeSummaryDto {
  id: string;
  movieId: string;
  cinemaId?: string;
  auditoriumId: string;
  startsAt: string;
  endsAt: string;
  format: ShowtimeFormat;
  state: 'draft' | 'on_sale' | 'sales_paused' | 'started' | 'completed' | 'cancelled';
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const moviesQueryKeys = {
  all: ['movies'] as const,
  list: (params: ListMoviesParams) => ['movies', 'list', params] as const,
  autocomplete: (q: string, limit: number) => ['movies', 'autocomplete', q, limit] as const,
  detail: (movieId: string) => ['movies', 'detail', movieId] as const,
  showtimes: (movieId: string, cinemaId?: string, date?: string) =>
    ['movies', 'showtimes', movieId, cinemaId ?? '', date ?? ''] as const,
};

export async function fetchMovies(
  params: ListMoviesParams = {},
): Promise<ApiPaginatedResponse<MovieDto>> {
  const qs = buildQueryString({
    q: params.q,
    status: params.status,
    ageRating: params.ageRating,
    genre: params.genre,
    isHot: params.isHot !== undefined ? String(params.isHot) : undefined,
    cinemaId: params.cinemaId,
    date: params.date,
    format: params.format,
    timeFrom: params.timeFrom,
    timeTo: params.timeTo,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
    page: params.page,
    pageSize: params.pageSize,
  });
  return apiFetchPaginated<MovieDto>(`/movies${qs}`);
}

export async function fetchMovieAutocomplete(
  q: string,
  limit = 8,
): Promise<MovieAutocompleteItem[]> {
  const qs = buildQueryString({ q, limit });
  const res = await apiFetch<MovieAutocompleteItem[]>(`/movies/autocomplete${qs}`);
  return res.data;
}

export async function fetchMovieById(movieId: string): Promise<MovieDto> {
  const res = await apiFetch<MovieDto>(`/movies/${encodeURIComponent(movieId)}`);
  return res.data;
}

export async function fetchMovieShowtimes(
  movieId: string,
  cinemaId?: string,
  date?: string,
): Promise<ShowtimeSummaryDto[]> {
  const qs = buildQueryString({ movieId, cinemaId, date });
  const res = await apiFetch<ShowtimeSummaryDto[]>(`/showtimes${qs}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function createMovie(payload: CreateMoviePayload): Promise<MovieDto> {
  const res = await apiFetch<MovieDto>('/movies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateMovie(movieId: string, payload: UpdateMoviePayload): Promise<MovieDto> {
  const res = await apiFetch<MovieDto>(`/movies/${encodeURIComponent(movieId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function archiveMovie(movieId: string): Promise<void> {
  await apiFetch<void>(`/movies/${encodeURIComponent(movieId)}`, {
    method: 'DELETE',
  });
}

export function useMoviesQuery(params: ListMoviesParams) {
  return useQuery({
    queryKey: moviesQueryKeys.list(params),
    queryFn: () => fetchMovies(params),
  });
}

export function useMovieAutocompleteQuery(q: string, limit = 8) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: moviesQueryKeys.autocomplete(trimmed, limit),
    queryFn: () => fetchMovieAutocomplete(trimmed, limit),
    enabled: trimmed.length >= 1,
    staleTime: 15_000,
  });
}

export function useMovieDetailQuery(movieId: string | undefined) {
  return useQuery({
    queryKey: moviesQueryKeys.detail(movieId ?? ''),
    queryFn: () => fetchMovieById(movieId!),
    enabled: Boolean(movieId),
  });
}

export function useMovieShowtimesQuery(
  movieId: string | undefined,
  cinemaId?: string,
  date?: string,
) {
  return useQuery({
    queryKey: moviesQueryKeys.showtimes(movieId ?? '', cinemaId, date),
    queryFn: () => fetchMovieShowtimes(movieId!, cinemaId, date),
    enabled: Boolean(movieId),
    retry: false,
  });
}

export function useCreateMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createMovie,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: moviesQueryKeys.all });
    },
  });
}

export function useUpdateMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ movieId, payload }: { movieId: string; payload: UpdateMoviePayload }) =>
      updateMovie(movieId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: moviesQueryKeys.all });
    },
  });
}

export function useArchiveMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: archiveMovie,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: moviesQueryKeys.all });
    },
  });
}
