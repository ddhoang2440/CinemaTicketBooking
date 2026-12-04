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

/** Owner reference used by seat hold groups: `user:<id>` for authenticated members only. */
export function holdOwnerRef(req: Request): string {
  const userId = req.auth?.type === 'user' ? req.auth.userId : req.user?.id;
  if (userId) return `user:${userId}`;
  throw new AppError(401, 'UNAUTHORIZED', 'Customer authentication is required');
}

export interface BookingAccess {
  userId?: string;
}

/** Who may read or cancel a booking: its authenticated member owner. */
export function bookingAccess(req: Request): BookingAccess {
  const userId = req.auth?.type === 'user' ? req.auth.userId : req.user?.id;
  return { userId };
}

/** Restricts a query on bookings (aliased `alias`) to the authenticated member; matches nothing if unauthenticated. */
export function ownedBy(
  query: Knex.QueryBuilder,
  access: BookingAccess,
  alias = 'b',
): Knex.QueryBuilder {
  return query.where((owner) => {
    owner.whereRaw('false');
    if (access.userId) owner.orWhere(`${alias}.user_id`, access.userId);
  });
}
