import type { Knex } from 'knex';
import { ownedBy, type BookingAccess } from '../bookings/bookings.identity.js';

/**
 * SQL access for tickets.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface TicketDetailRow {
  id: string;
  booking_id: string;
  showtime_id: string;
  seat_id: string;
  status: string;
}

export function findTicketOfConfirmedBooking(
  db: Knex,
  ticketId: string,
  access: BookingAccess,
): Promise<TicketDetailRow | undefined> {
  return ownedBy(
    db('core.tickets as t')
      .join('core.bookings as b', 'b.id', 't.booking_id')
      .where({ 't.id': ticketId, 'b.status': 'confirmed' }),
    access,
  )
    .select('t.id', 't.booking_id', 't.showtime_id', 't.seat_id', 't.status')
    .first();
}
