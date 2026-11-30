import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import type { BookingAccess } from '../bookings/bookings.identity.js';
import { deriveQrToken } from './ticket-qr.js';
import { findTicketOfConfirmedBooking } from './tickets.repository.js';

/**
 * E-ticket read model; the QR token is re-derived on every read and never stored (R-17).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export async function getTicket(ticketId: string, access: BookingAccess) {
  const ticket = await findTicketOfConfirmedBooking(getDb(), ticketId, access);
  if (!ticket) throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
  return {
    id: ticket.id,
    bookingId: ticket.booking_id,
    showtimeId: ticket.showtime_id,
    seatId: ticket.seat_id,
    status: ticket.status,
    qrCode: deriveQrToken(ticket.id),
  };
}
