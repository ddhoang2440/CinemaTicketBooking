import { signServiceJwt } from '@cinema/shared-utils';
import { AppError } from '../../common/errors/AppError.js';
import { env } from '../../config/env.js';

/**
 * core-service client (internal-api.yaml getInternalBooking / notifyBookingPaymentResult).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface CoreBooking {
  id: string;
  bookingCode: string;
  userId: string | null;
  status: string;
  totalVnd: number;
  expiresAt: string;
}

export interface PaymentResultRequest {
  paymentId: string;
  eventId: string;
  status: 'succeeded' | 'failed';
  amountVnd: number;
  idempotencyKey: string;
}

export type CoreBookingStatus = 'confirmed' | 'refund_pending' | 'payment_failed';

const TIMEOUT_MS = 3000;

async function callCore(
  method: 'GET' | 'POST',
  path: string,
  scope: string,
  body?: unknown,
): Promise<Response> {
  const token = signServiceJwt({
    sub: 'payment-service',
    aud: 'core-service',
    scope: [scope],
    secret: env.SERVICE_JWT_SECRET,
    issuer: env.SERVICE_JWT_ISSUER,
  });
  try {
    return await fetch(`${env.CORE_SERVICE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AppError(502, 'CORE_UNAVAILABLE', 'core-service is not reachable');
  }
}

async function readData<T>(response: Response): Promise<T> {
  try {
    return ((await response.json()) as { data: T }).data;
  } catch {
    throw new AppError(502, 'CORE_UNAVAILABLE', 'core-service returned an unreadable response');
  }
}

/** Exported as an object so tests can replace the methods. */
export const coreClient = {
  /** Returns null when core does not know the booking. */
  async getBooking(bookingId: string): Promise<CoreBooking | null> {
    const response = await callCore('GET', `/internal/bookings/${bookingId}`, 'booking:read');
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new AppError(502, 'CORE_UNAVAILABLE', `core-service answered ${response.status}`);
    }
    return readData<CoreBooking>(response);
  },

  async notifyPaymentResult(
    bookingId: string,
    request: PaymentResultRequest,
  ): Promise<{ bookingId: string; bookingStatus: CoreBookingStatus }> {
    const response = await callCore(
      'POST',
      `/internal/bookings/${bookingId}/payment-result`,
      'booking:payment-result',
      request,
    );
    // 4xx (booking unknown, amount mismatch) is permanent: a provider retry cannot fix it.
    if (response.status === 404 || response.status === 409) {
      throw new AppError(
        409,
        'CORE_REJECTED',
        `core-service rejected the result (${response.status})`,
      );
    }
    if (!response.ok) {
      throw new AppError(502, 'CORE_UNAVAILABLE', `core-service answered ${response.status}`);
    }
    return readData(response);
  },
};
