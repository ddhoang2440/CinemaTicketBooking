import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../common/errors/AppError.js';
import { env } from '../../config/env.js';

/**
 * HMAC-SHA256 webhook signature: hex(HMAC(PAYMENT_WEBHOOK_SECRET, `${timestamp}.${rawBody}`)).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export const TOLERANCE_SECONDS = 300;

export function signWebhook(timestamp: string, rawBody: string): string {
  return createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

/** Throws 401 INVALID_SIGNATURE for a missing, stale, or non-matching signature. */
export function verifyWebhook(
  rawBody: string,
  signature: string | undefined,
  timestamp: string | undefined,
): void {
  const invalid = () => new AppError(401, 'INVALID_SIGNATURE', 'Invalid webhook signature');
  if (!signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) throw invalid();
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > TOLERANCE_SECONDS) {
    throw invalid();
  }
  const expected = Buffer.from(signWebhook(timestamp, rawBody), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw invalid();
}
