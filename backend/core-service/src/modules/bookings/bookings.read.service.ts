import { AppError } from '../../common/errors/AppError.js';
import { logger } from '../../common/utils/logger.js';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { deriveQrToken } from '../tickets/ticket-qr.js';
import type { BookingAccess } from './bookings.identity.js';
import { paymentClient } from './payment.client.js';
import * as repo from './bookings.read.repository.js';

/**
 * Customer read model: booking history and booking detail with tickets, QR and payment.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

function toSummary(row: repo.SummaryRow) {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    status: row.status,
    totalVnd: Number(row.total_vnd),
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    showtime: {
      id: row.showtime_id,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      format: row.format,
    },
    movie: { id: row.movie_id, title: row.movie_title, posterUrl: row.poster_url },
    cinema: { id: row.cinema_id, name: row.cinema_name },
    auditorium: { id: row.auditorium_id, name: row.auditorium_name },
    seats: row.seats,
    ticketCount: row.ticket_statuses.length,
    ticketStatuses: row.ticket_statuses,
  };
}

export async function listMyBookings(access: BookingAccess) {
  const rows = await repo.listSummaries(getDb(), access);
  return rows.map(toSummary);
}

async function loadPayment(bookingId: string) {
  try {
    const payment = await paymentClient.getPaymentByBooking(bookingId);
    if (!payment) return null;
    return {
      paymentId: payment.id,
      method: 'mock' as const,
      status: payment.status,
      amountVnd: payment.amountVnd,
      processedAt: payment.processedAt,
    };
  } catch (error) {
    logger.warn('Payment lookup failed for booking detail', {
      bookingId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function getMyBooking(bookingId: string, access: BookingAccess) {
  const db = getDb();
  const row = await repo.findSummary(db, bookingId, access);
  if (!row) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');

  const [seats, concessions, tickets, payment, cutoffOk] = await Promise.all([
    repo.listDetailSeats(db, bookingId),
    repo.listDetailConcessions(db, bookingId),
    repo.listDetailTickets(db, bookingId),
    loadPayment(bookingId),
    repo.showtimeStartsAtLeastIn(db, row.showtime_id, env.CANCELLATION_CUTOFF_MINUTES),
  ]);
  const confirmed = row.status === 'confirmed';

  return {
    ...toSummary(row),
    contact: {
      fullName: row.contact_name,
      email: row.contact_email,
      phone: row.contact_phone,
    },
    seats: seats.map((s) => ({
      seatId: s.seat_id,
      label: s.label,
      seatType: s.seat_type,
      unitPriceVnd: Number(s.unit_price_vnd),
    })),
    concessions: concessions.map((c) => ({
      concessionId: c.concession_id,
      name: c.name,
      quantity: c.quantity,
      unitPriceVnd: Number(c.unit_price_vnd),
    })),
    tickets: tickets.map((t) => ({
      id: t.id,
      seatId: t.seat_id,
      seatLabel: t.label,
      status: t.status,
      qrCode: t.status === 'valid' && confirmed ? deriveQrToken(t.id) : null,
    })),
    payment,
    // cancellation_pending = the refund failed; cancelBooking accepts a retry from that state.
    cancellable:
      row.status === 'cancellation_pending' ||
      (confirmed && cutoffOk && !tickets.some((t) => t.status === 'used')),
  };
}
