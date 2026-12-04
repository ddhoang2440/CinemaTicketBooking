import type { Knex } from 'knex';
import { ownedBy, type BookingAccess } from './bookings.identity.js';

/**
 * SQL access for bookings. Every function takes a Knex transaction so callers control locking.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface BookingRow {
  id: string;
  booking_code: string;
  user_id: string | null;
  hold_group_id: string;
  payment_id: string | null;
  status: string;
  total_vnd: string;
  expires_at: Date;
}

export interface HoldGroupRow {
  id: string;
  showtime_id: string;
  owner_ref: string;
  status: string;
  expires_at: Date;
  is_live: boolean;
}

export interface HeldSeat {
  seat_id: string;
  seat_type: string;
  couple_pair_id: string | null;
}

export interface TicketRow {
  id: string;
  seat_id: string;
  status: string;
}

const ACTIVE_STATUSES = ['pending_payment', 'confirmed', 'cancellation_pending'];

export function lockHoldGroup(trx: Knex, id: string): Promise<HoldGroupRow | undefined> {
  return trx('core.seat_hold_groups')
    .select('*', trx.raw('(status = ? AND expires_at > now()) AS is_live', ['active']))
    .where({ id })
    .forUpdate()
    .first();
}

export function findByIdempotencyKey(
  trx: Knex,
  holdGroupId: string,
  key: string,
): Promise<BookingRow | undefined> {
  return trx('core.bookings').where({ hold_group_id: holdGroupId, idempotency_key: key }).first();
}

export async function hasActiveBooking(trx: Knex, holdGroupId: string): Promise<boolean> {
  const row = await trx('core.bookings')
    .where({ hold_group_id: holdGroupId })
    .whereIn('status', ACTIVE_STATUSES)
    .first('id');
  return row !== undefined;
}

export function findShowtime(
  trx: Knex,
  id: string,
): Promise<{ state: string; is_future: boolean } | undefined> {
  return trx('core.showtimes')
    .select('state', trx.raw('(starts_at > now()) AS is_future'))
    .where({ id })
    .first();
}

export function listHeldSeats(trx: Knex, holdGroupId: string): Promise<HeldSeat[]> {
  return trx('core.seat_holds as h')
    .join('core.seats as s', 's.id', 'h.seat_id')
    .where({ 'h.hold_group_id': holdGroupId, 'h.status': 'active' })
    .select('h.seat_id', 's.seat_type', 's.couple_pair_id');
}

export async function seatPrices(trx: Knex, showtimeId: string): Promise<Map<string, number>> {
  const rows = await trx('core.ticket_prices')
    .where({ showtime_id: showtimeId })
    .select('seat_type', 'amount_vnd');
  return new Map(rows.map((r) => [r.seat_type as string, Number(r.amount_vnd)]));
}

export function findConcessions(
  trx: Knex,
  ids: string[],
): Promise<{ id: string; unit_price_vnd: string; is_available: boolean }[]> {
  return trx('core.concessions').whereIn('id', ids).select('id', 'unit_price_vnd', 'is_available');
}

export async function insertBooking(trx: Knex, row: Record<string, unknown>): Promise<BookingRow> {
  const [booking] = await trx('core.bookings').insert(row).returning('*');
  return booking as BookingRow;
}

export async function insertBookingSeats(
  trx: Knex,
  rows: { booking_id: string; showtime_id: string; seat_id: string; unit_price_vnd: number }[],
): Promise<void> {
  await trx('core.booking_seats').insert(rows);
}

export async function insertBookingConcessions(
  trx: Knex,
  rows: { booking_id: string; concession_id: string; quantity: number; unit_price_vnd: number }[],
): Promise<void> {
  if (rows.length > 0) await trx('core.booking_concessions').insert(rows);
}

export function lockBooking(trx: Knex, id: string): Promise<BookingRow | undefined> {
  return trx('core.bookings').where({ id }).forUpdate().first();
}

export function lockOwnedBooking(
  trx: Knex,
  id: string,
  access: BookingAccess,
): Promise<BookingRow | undefined> {
  return ownedBy(trx('core.bookings as b').where('b.id', id), access)
    .select('b.*')
    .forUpdate()
    .first();
}

export function findBookingByCode(
  trx: Knex,
  code: string,
  guestTokenHash: string,
): Promise<BookingRow | undefined> {
  return trx('core.bookings')
    .where({ booking_code: code, guest_token_hash: guestTokenHash })
    .first();
}

export function findOwnedBookingByCode(
  trx: Knex,
  code: string,
  access: BookingAccess,
): Promise<BookingRow | undefined> {
  return ownedBy(trx('core.bookings as b').where('b.booking_code', code), access)
    .select('b.*')
    .first();
}

export function listTickets(trx: Knex, bookingId: string, lock = false): Promise<TicketRow[]> {
  const query = trx('core.tickets')
    .where({ booking_id: bookingId })
    .select('id', 'seat_id', 'status')
    .orderBy('created_at');
  return lock ? query.forUpdate() : query;
}

/** True when the booking's showtime starts at least `minutes` from now (database clock). */
export async function startsAtLeastIn(
  trx: Knex,
  holdGroupId: string,
  minutes: number,
): Promise<boolean> {
  const row = await trx('core.seat_hold_groups as g')
    .join('core.showtimes as s', 's.id', 'g.showtime_id')
    .where('g.id', holdGroupId)
    .first(trx.raw('(s.starts_at - now() >= make_interval(mins => ?)) AS ok', [minutes]));
  return row?.ok === true;
}

export async function setBookingStatus(
  trx: Knex,
  id: string,
  status: string,
  extra: Record<string, unknown> = {},
): Promise<BookingRow> {
  const [row] = await trx('core.bookings')
    .where({ id })
    .update({ status, updated_at: trx.fn.now(), ...extra })
    .returning('*');
  return row as BookingRow;
}

export async function setGuestTokenHash(trx: Knex, id: string, hash: string): Promise<void> {
  await trx('core.bookings')
    .where({ id })
    .update({ guest_token_hash: hash, updated_at: trx.fn.now() });
}

export async function cancelTickets(trx: Knex, bookingId: string): Promise<void> {
  await trx('core.tickets')
    .where({ booking_id: bookingId })
    .update({ status: 'cancelled', updated_at: trx.fn.now() });
}

/** Cancels every active allocation of the booking, so couple pairs are released together. */
export async function cancelAllocations(trx: Knex, bookingId: string): Promise<void> {
  await trx('core.seat_allocations')
    .where({ booking_id: bookingId, status: 'active' })
    .update({ status: 'cancelled', cancelled_at: trx.fn.now(), updated_at: trx.fn.now() });
}

export async function confirmHold(trx: Knex, holdGroupId: string): Promise<void> {
  await trx('core.seat_holds')
    .where({ hold_group_id: holdGroupId, status: 'active' })
    .update({ status: 'confirmed', updated_at: trx.fn.now() });
  await trx('core.seat_hold_groups')
    .where({ id: holdGroupId })
    .update({ status: 'confirmed', updated_at: trx.fn.now() });
}

export async function allocateBookedSeats(
  trx: Knex,
  bookingId: string,
  holdGroupId: string,
): Promise<{ showtime_id: string; seat_id: string }[]> {
  await trx.raw(
    `INSERT INTO core.seat_allocations (showtime_id, auditorium_id, seat_id, booking_id, hold_group_id)
     SELECT bs.showtime_id, st.auditorium_id, bs.seat_id, bs.booking_id, ?
       FROM core.booking_seats bs
       JOIN core.showtimes st ON st.id = bs.showtime_id
      WHERE bs.booking_id = ?`,
    [holdGroupId, bookingId],
  );
  return trx('core.booking_seats')
    .where({ booking_id: bookingId })
    .select('showtime_id', 'seat_id');
}

export async function insertTickets(
  trx: Knex,
  rows: {
    id: string;
    booking_id: string;
    showtime_id: string;
    seat_id: string;
    qr_token_hash: string;
  }[],
): Promise<void> {
  await trx('core.tickets').insert(rows);
}
