import { apiFetch, PAYMENT_API_BASE_URL } from '@/lib/api/client';

/**
 * payment-service calls for the mock payment flow.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface StartedPayment {
  paymentId: string;
  bookingId: string;
  status: 'initiated';
  amountVnd: number;
  paymentUrl: string;
}

export interface MockCompleteResult {
  paymentId: string;
  paymentStatus: string;
  bookingStatus: 'confirmed' | 'refund_pending' | 'payment_failed';
}

export async function startPayment(
  bookingId: string,
  idempotencyKey: string,
): Promise<StartedPayment> {
  const res = await apiFetch<StartedPayment>(`${PAYMENT_API_BASE_URL}/payments`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ bookingId, method: 'mock' }),
  });
  return res.data;
}

export async function mockComplete(
  paymentId: string,
  outcome: 'succeeded' | 'failed',
): Promise<MockCompleteResult> {
  const res = await apiFetch<MockCompleteResult>(
    `${PAYMENT_API_BASE_URL}/payments/${paymentId}/mock-complete`,
    { method: 'POST', body: JSON.stringify({ outcome }) },
  );
  return res.data;
}
