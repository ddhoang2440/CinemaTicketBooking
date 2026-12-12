import type { Knex } from 'knex';
import type {
  ShowtimeAttendeeItem,
  ShowtimeSummaryRow,
  TicketCheckinLookupRow,
} from './checkins.types.js';

export class CheckinsRepository {
  async findShowtimeById(db: Knex, showtimeId: string): Promise<ShowtimeSummaryRow | null> {
    const row = await db('core.showtimes as s')
      .join('core.cinemas as c', 'c.id', 's.cinema_id')
      .join('core.auditoriums as a', 'a.id', 's.auditorium_id')
      .join('core.movies as m', 'm.id', 's.movie_id')
      .where('s.id', showtimeId)
      .select(
        's.id',
        's.cinema_id',
        'c.name as cinema_name',
        'a.name as auditorium_name',
        'm.title as movie_title',
        's.starts_at',
        's.state',
      )
      .first();
    return (row as ShowtimeSummaryRow | undefined) ?? null;
  }

  async findTicketByQrHash(
    db: Knex,
    qrTokenHash: string,
    forUpdate = false,
  ): Promise<TicketCheckinLookupRow | null> {
    let query = db('core.tickets as t')
      .join('core.bookings as b', 'b.id', 't.booking_id')
      .join('core.showtimes as s', 's.id', 't.showtime_id')
      .join('core.cinemas as c', 'c.id', 's.cinema_id')
      .join('core.auditoriums as a', 'a.id', 's.auditorium_id')
      .join('core.movies as m', 'm.id', 's.movie_id')
      .join('core.seats as st', 'st.id', 't.seat_id')
      .leftJoin('core.ticket_checkins as tc', 'tc.ticket_id', 't.id')
      .where('t.qr_token_hash', qrTokenHash)
      .select(
        't.id as ticket_id',
        'b.id as booking_id',
        'b.booking_code',
        'b.status as booking_status',
        'b.contact_name as customer_name',
        'b.contact_email as customer_email',
        't.showtime_id',
        's.starts_at as showtime_starts_at',
        's.state as showtime_state',
        's.cinema_id',
        'c.name as cinema_name',
        'a.name as auditorium_name',
        'm.title as movie_title',
        't.seat_id',
        'st.row_label',
        'st.seat_number',
        'st.seat_type',
        't.status as ticket_status',
        'tc.id as checkin_id',
        'tc.checked_in_at',
      );

    if (forUpdate) {
      query = query.forUpdate('t');
    }

    const row = await query.first();
    return (row as TicketCheckinLookupRow | undefined) ?? null;
  }

  async insertCheckin(
    trx: Knex.Transaction,
    params: { ticketId: string; staffId: string; showtimeId: string },
  ): Promise<{ id: string; checked_in_at: Date | string }> {
    const [inserted] = await trx('core.ticket_checkins')
      .insert({
        ticket_id: params.ticketId,
        staff_id: params.staffId,
        showtime_id: params.showtimeId,
      })
      .returning(['id', 'checked_in_at']);

    return inserted as { id: string; checked_in_at: Date | string };
  }

  async markTicketUsed(trx: Knex.Transaction, ticketId: string): Promise<void> {
    await trx('core.tickets')
      .where({ id: ticketId })
      .update({ status: 'used', updated_at: trx.fn.now() });
  }

  async insertAuditLog(
    trx: Knex.Transaction,
    params: { actorId: string; action: string; targetId: string; metadata: Record<string, unknown> },
  ): Promise<void> {
    await trx('core.audit_logs').insert({
      actor_id: params.actorId,
      action: params.action,
      target_id: params.targetId,
      metadata_redacted: params.metadata,
    });
  }

  async listAttendeesByShowtime(db: Knex, showtimeId: string): Promise<ShowtimeAttendeeItem[]> {
    const rows = await db('core.tickets as t')
      .join('core.bookings as b', 'b.id', 't.booking_id')
      .join('core.seats as st', 'st.id', 't.seat_id')
      .leftJoin('core.ticket_checkins as tc', 'tc.ticket_id', 't.id')
      .where('t.showtime_id', showtimeId)
      .where('b.status', 'confirmed')
      .orderBy(['st.row_label', 'st.seat_number'])
      .select(
        't.id as ticket_id',
        'b.booking_code',
        'b.contact_name as customer_name',
        'b.contact_email as customer_email',
        'st.row_label',
        'st.seat_number',
        'st.seat_type',
        't.status as ticket_status',
        'tc.checked_in_at',
      );

    return rows.map((row) => ({
      ticketId: String(row.ticket_id),
      bookingCode: String(row.booking_code),
      customerName: String(row.customer_name),
      customerEmail: String(row.customer_email),
      seatLabel: `${String(row.row_label)}${String(row.seat_number)}`,
      seatType: String(row.seat_type),
      ticketStatus: String(row.ticket_status),
      checkedInAt: row.checked_in_at ? new Date(row.checked_in_at as string | Date).toISOString() : null,
    }));
  }
}

export const checkinsRepository = new CheckinsRepository();
