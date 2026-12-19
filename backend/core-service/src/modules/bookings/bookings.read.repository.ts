import type { Knex } from 'knex';
import { ownedBy, type BookingAccess } from './bookings.identity.js';

/**
 * Read-only SQL for the customer booking list and detail (GET /bookings/me, /bookings/:id).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface SummaryRow {
  id: string;
  booking_code: string;
  status: string;
  total_vnd: string;
  created_at: Date;
  expires_at: Date;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  showtime_id: string;
  starts_at: Date;
  ends_at: Date;
  format: string;
  movie_id: string;
  movie_title: string;
  poster_url: string | null;
  cinema_id: string;
  cinema_name: string;
  auditorium_id: string;
  auditorium_name: string;
  seats: { seatId: string; label: string }[];
  ticket_statuses: string[];
}

/** Bookings of the caller with showtime, movie, cinema, seat labels and ticket statuses in one query. */
function summaryQuery(db: Knex, access: BookingAccess): Knex.QueryBuilder {
  return ownedBy(
    db('core.bookings as b')
      .join('core.seat_hold_groups as g', 'g.id', 'b.hold_group_id')
      .join('core.showtimes as st', 'st.id', 'g.showtime_id')
      .join('core.movies as m', 'm.id', 'st.movie_id')
      .join('core.cinemas as c', 'c.id', 'st.cinema_id')
      .join('core.auditoriums as a', 'a.id', 'st.auditorium_id'),
    access,
  ).select(
    'b.id',
    'b.booking_code',
    'b.status',
    'b.total_vnd',
    'b.created_at',
    'b.expires_at',
    'b.contact_name',
    'b.contact_email',
    'b.contact_phone',
    'st.id as showtime_id',
    'st.starts_at',
    'st.ends_at',
    'st.format',
    'm.id as movie_id',
    'm.title as movie_title',
    'm.poster_url',
    'c.id as cinema_id',
    'c.name as cinema_name',
    'a.id as auditorium_id',
    'a.name as auditorium_name',
    db.raw(`(SELECT coalesce(json_agg(json_build_object('seatId', s.id,
              'label', s.row_label || s.seat_number) ORDER BY s.row_label, s.seat_number), '[]'::json)
            FROM core.booking_seats bs JOIN core.seats s ON s.id = bs.seat_id
            WHERE bs.booking_id = b.id) AS seats`),
    db.raw(`(SELECT coalesce(json_agg(t.status ORDER BY t.created_at), '[]'::json)
            FROM core.tickets t WHERE t.booking_id = b.id) AS ticket_statuses`),
  );
}

export function listSummaries(db: Knex, access: BookingAccess): Promise<SummaryRow[]> {
  return summaryQuery(db, access).orderBy('b.created_at', 'desc');
}

export function findSummary(
  db: Knex,
  id: string,
  access: BookingAccess,
): Promise<SummaryRow | undefined> {
  return summaryQuery(db, access).where('b.id', id).first();
}

export interface DetailSeatRow {
  seat_id: string;
  label: string;
  seat_type: string;
  unit_price_vnd: string;
}

export function listDetailSeats(db: Knex, bookingId: string): Promise<DetailSeatRow[]> {
  return db('core.booking_seats as bs')
    .join('core.seats as s', 's.id', 'bs.seat_id')
    .where('bs.booking_id', bookingId)
    .orderBy(['s.row_label', 's.seat_number'])
    .select(
      'bs.seat_id',
      db.raw('s.row_label || s.seat_number AS label'),
      's.seat_type',
      'bs.unit_price_vnd',
    );
}

export function listDetailConcessions(
  db: Knex,
  bookingId: string,
): Promise<{ concession_id: string; name: string; quantity: number; unit_price_vnd: string }[]> {
  return db('core.booking_concessions as bc')
    .join('core.concessions as c', 'c.id', 'bc.concession_id')
    .where('bc.booking_id', bookingId)
    .orderBy('c.name')
    .select('bc.concession_id', 'c.name', 'bc.quantity', 'bc.unit_price_vnd');
}

export function listDetailTickets(
  db: Knex,
  bookingId: string,
): Promise<{ id: string; seat_id: string; label: string; status: string }[]> {
  return db('core.tickets as t')
    .join('core.seats as s', 's.id', 't.seat_id')
    .where('t.booking_id', bookingId)
    .orderBy(['s.row_label', 's.seat_number'])
    .select('t.id', 't.seat_id', db.raw('s.row_label || s.seat_number AS label'), 't.status');
}

/** True when the showtime starts at least `minutes` from now (database clock). */
export async function showtimeStartsAtLeastIn(
  db: Knex,
  showtimeId: string,
  minutes: number,
): Promise<boolean> {
  const row = await db('core.showtimes')
    .where({ id: showtimeId })
    .first(db.raw('(starts_at - now() >= make_interval(mins => ?)) AS ok', [minutes]));
  return row?.ok === true;
}
