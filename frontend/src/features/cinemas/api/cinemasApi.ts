import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiPaginatedResponse } from '@cinema/shared-types';
import { apiFetch, apiFetchPaginated } from '@/lib/api/client';

export type CinemaStatus = 'active' | 'inactive' | 'maintenance';
export type AuditoriumFormat = '2D' | '3D' | 'IMAX' | '4DX';
export type SeatType = 'standard' | 'vip' | 'couple';

export interface CinemaDto {
  id: string;
  name: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  status: CinemaStatus;
}

export interface AuditoriumDto {
  id: string;
  cinemaId: string;
  name: string;
  totalSeats: number;
  supportedFormats: AuditoriumFormat[];
  status: CinemaStatus;
}

export interface SeatMapItemDto {
  seatId: string;
  row: string;
  number: number;
  seatType: SeatType;
  couplePairId: string | null;
  isActive: boolean;
}

export interface ListCinemasParams {
  q?: string;
  city?: string;
  status?: CinemaStatus;
  page?: number;
  pageSize?: number;
}

export interface CreateCinemaPayload {
  name: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  status: CinemaStatus;
}

export type UpdateCinemaPayload = Partial<CreateCinemaPayload>;

export interface CreateAuditoriumPayload {
  cinemaId: string;
  name: string;
  supportedFormats: AuditoriumFormat[];
  totalSeats: number;
  status: CinemaStatus;
}

export interface UpdateAuditoriumPayload {
  name?: string;
  supportedFormats?: AuditoriumFormat[];
  totalSeats?: number;
  status?: CinemaStatus;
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

export const cinemasQueryKeys = {
  all: ['cinemas'] as const,
  list: (params: ListCinemasParams) => ['cinemas', 'list', params] as const,
  auditoriums: (cinemaId: string) => ['cinemas', 'auditoriums', cinemaId] as const,
  seats: (auditoriumId: string) => ['auditoriums', 'seats', auditoriumId] as const,
};

export async function fetchCinemas(
  params: ListCinemasParams = {},
): Promise<ApiPaginatedResponse<CinemaDto>> {
  const qs = buildQueryString({
    q: params.q,
    city: params.city,
    status: params.status,
    page: params.page,
    pageSize: params.pageSize,
  });
  return apiFetchPaginated<CinemaDto>(`/cinemas${qs}`);
}

export async function fetchAuditoriumsByCinema(cinemaId: string): Promise<AuditoriumDto[]> {
  const res = await apiFetch<AuditoriumDto[]>(`/cinemas/${encodeURIComponent(cinemaId)}/auditoriums`);
  return res.data;
}

export async function fetchAuditoriumSeats(auditoriumId: string): Promise<SeatMapItemDto[]> {
  const res = await apiFetch<SeatMapItemDto[]>(
    `/auditoriums/${encodeURIComponent(auditoriumId)}/seats`,
  );
  return res.data;
}

export async function createCinema(payload: CreateCinemaPayload): Promise<CinemaDto> {
  const res = await apiFetch<CinemaDto>('/cinemas', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateCinema(
  cinemaId: string,
  payload: UpdateCinemaPayload,
): Promise<CinemaDto> {
  const res = await apiFetch<CinemaDto>(`/cinemas/${encodeURIComponent(cinemaId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function createAuditorium(payload: CreateAuditoriumPayload): Promise<AuditoriumDto> {
  const res = await apiFetch<AuditoriumDto>('/auditoriums', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateAuditorium(
  auditoriumId: string,
  payload: UpdateAuditoriumPayload,
): Promise<AuditoriumDto> {
  const res = await apiFetch<AuditoriumDto>(`/auditoriums/${encodeURIComponent(auditoriumId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export function useCinemasQuery(params: ListCinemasParams = { page: 1, pageSize: 50 }) {
  return useQuery({
    queryKey: cinemasQueryKeys.list(params),
    queryFn: () => fetchCinemas(params),
  });
}

export function useCinemaAuditoriumsQuery(cinemaId: string | undefined) {
  return useQuery({
    queryKey: cinemasQueryKeys.auditoriums(cinemaId ?? ''),
    queryFn: () => fetchAuditoriumsByCinema(cinemaId!),
    enabled: Boolean(cinemaId),
  });
}

export function useAuditoriumSeatsQuery(auditoriumId: string | undefined) {
  return useQuery({
    queryKey: cinemasQueryKeys.seats(auditoriumId ?? ''),
    queryFn: () => fetchAuditoriumSeats(auditoriumId!),
    enabled: Boolean(auditoriumId),
  });
}

export function useCreateCinemaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCinema,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cinemasQueryKeys.all });
    },
  });
}

export function useUpdateCinemaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cinemaId, payload }: { cinemaId: string; payload: UpdateCinemaPayload }) =>
      updateCinema(cinemaId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cinemasQueryKeys.all });
    },
  });
}

export function useCreateAuditoriumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAuditorium,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: cinemasQueryKeys.auditoriums(variables.cinemaId),
      });
    },
  });
}

export function useUpdateAuditoriumMutation(cinemaId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      auditoriumId,
      payload,
    }: {
      auditoriumId: string;
      payload: UpdateAuditoriumPayload;
    }) => updateAuditorium(auditoriumId, payload),
    onSuccess: () => {
      if (cinemaId) {
        void queryClient.invalidateQueries({ queryKey: cinemasQueryKeys.auditoriums(cinemaId) });
      }
      void queryClient.invalidateQueries({ queryKey: cinemasQueryKeys.all });
    },
  });
}
