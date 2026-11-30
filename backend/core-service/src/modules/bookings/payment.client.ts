import { signServiceJwt } from '@cinema/shared-utils';
import { env } from '../../config/env.js';

/**
 * Minimal payment-service client (internal-api.yaml createInternalPaymentRefund).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface RefundRequest {
  bookingId: string;
  amountVnd: number;
  reason: 'customer_cancelled' | 'hold_expired_compensation';
  idempotencyKey: string;
}

/** Exported as an object so tests can replace `refund`. Throws when the refund is not accepted. */
export const paymentClient = {
  async refund(paymentId: string, request: RefundRequest): Promise<void> {
    const token = signServiceJwt({
      sub: 'core-service',
      aud: 'payment-service',
      scope: ['payment:refund'],
      secret: env.SERVICE_JWT_SECRET,
      issuer: env.SERVICE_JWT_ISSUER,
    });
    const response = await fetch(
      `${env.PAYMENT_SERVICE_URL}/internal/payments/${paymentId}/refund`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new Error(`payment-service refund failed with status ${response.status}`);
    }
  },
};
