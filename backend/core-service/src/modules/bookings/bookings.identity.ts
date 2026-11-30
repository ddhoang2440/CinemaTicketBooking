import { createHash } from 'node:crypto';
import type { Request } from 'express';
import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';

/**
 * Caller identity helpers shared by bookings and tickets.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Owner reference used by seat hold groups: `user:<id>` or `guest:<sha256(X-Guest-Session)>`. */
export function holdOwnerRef(req: Request): string {
  if (req.user?.id) return `user:${req.user.id}`;
  const session = req.header('x-guest-session');
  if (session) return `guest:${sha256Hex(session)}`;
  throw new AppError(401, 'UNAUTHORIZED', 'Customer login or X-Guest-Session is required');
}

export interface BookingAccess {
  userId?: string;
  guestTokenHash?: string;
}

/** Who may read or cancel a booking: its customer, or the holder of its guest booking token. */
export function bookingAccess(req: Request): BookingAccess {
  const token = req.header('x-guest-booking-token');
  return { userId: req.user?.id, guestTokenHash: token ? sha256Hex(token) : undefined };
}

/** Restricts a query on bookings (aliased `alias`) to the caller; matches nothing if anonymous. */
export function ownedBy(
  query: Knex.QueryBuilder,
  access: BookingAccess,
  alias = 'b',
): Knex.QueryBuilder {
  return query.where((owner) => {
    owner.whereRaw('false');
    if (access.userId) owner.orWhere(`${alias}.user_id`, access.userId);
    if (access.guestTokenHash) owner.orWhere(`${alias}.guest_token_hash`, access.guestTokenHash);
  });
}
