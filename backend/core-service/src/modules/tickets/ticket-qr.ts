import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * QR token derivation (R-17): the token is never stored, only its SHA-256 hash.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export function deriveQrToken(ticketId: string): string {
  return createHmac('sha256', env.QR_TOKEN_SECRET).update(ticketId).digest('base64url');
}
