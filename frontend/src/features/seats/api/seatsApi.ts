import type { ApiErrorResponse } from '@cinema/shared-types';
import { API_BASE_URL, ApiClientError, apiFetch } from '@/lib/api/client';
import { tokenStorage } from '@/lib/auth/tokenStorage';
import type { SeatHoldDto, SeatStateDto } from '@/features/seats/types';

export const seatsApi = {
  async getShowtimeSeats(showtimeId: string) {
    return apiFetch<SeatStateDto[]>(`/showtimes/${encodeURIComponent(showtimeId)}/seats`);
  },

  async createSeatHold(showtimeId: string, seatIds: string[], idempotencyKey: string) {
    return apiFetch<SeatHoldDto>('/seat-holds', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ showtimeId, seatIds }),
    });
  },

  async getSeatHold(holdId: string) {
    return apiFetch<SeatHoldDto>(`/seat-holds/${encodeURIComponent(holdId)}`);
  },

  /**
   * DELETE /api/v1/seat-holds/:holdId returns HTTP 204 No Content on success.
   */
  async releaseSeatHold(holdId: string): Promise<void> {
    const headers = new Headers();
    const token = tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(`${API_BASE_URL}/seat-holds/${encodeURIComponent(holdId)}`, {
      method: 'DELETE',
      headers,
      credentials: 'include',
    });

    if (!response.ok) {
      let errorBody: Partial<ApiErrorResponse> | undefined;
      try {
        errorBody = (await response.json()) as Partial<ApiErrorResponse>;
      } catch {
        // ignore non-JSON body
      }
      throw new ApiClientError(
        response.status,
        errorBody?.error?.code ?? 'HTTP_ERROR',
        errorBody?.error?.message ?? `Request failed with status ${response.status}`,
        errorBody?.meta?.requestId,
      );
    }
  },
};

