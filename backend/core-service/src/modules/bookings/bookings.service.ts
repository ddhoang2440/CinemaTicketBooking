import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../../common/errors/AppError.js';
import { logger } from '../../common/utils/logger.js';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { deriveQrToken } from '../tickets/ticket-qr.js';
import { sha256Hex, type BookingAccess } from './bookings.identity.js';
import * as repo from './bookings.repository.js';
import type { CreateBookingInput, PaymentResultInput } from './bookings.schemas.js';
import { paymentClient } from './payment.client.js';

/**
 * Booking lifecycle: create from a seat hold, guest lookup, cancel with refund, payment result.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface BookingView {
  id: string;
  bookingCode: string;
  status: string;
  totalVnd: number;
  expiresAt: string;
  guestAccessToken?: string;
  tickets?: { id: string; seatId: string; status: string }[];
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newBookingCode(): string {
  return Array.from(randomBytes(10), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function toView(row: repo.BookingRow): BookingView {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    status: row.status,
    totalVnd: Number(row.total_vnd),
    expiresAt: row.expires_at.toISOString(),
  };
}

export async function createBooking(args: {
  input: CreateBookingInput;
  idempotencyKey: string;
  ownerRef: string;
  userId?: string;
}): Promise<{ booking: BookingView; created: boolean }> {
  const { input, idempotencyKey, ownerRef, userId } = args;

  return getDb().transaction(async (trx) => {
    const hold = await repo.lockHoldGroup(trx, input.holdGroupId);
    if (!hold || hold.owner_ref !== ownerRef) {
      throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold not found');
    }

    const existing = await repo.findByIdempotencyKey(trx, hold.id, idempotencyKey);
    if (existing) {
      return { booking: toView(existing), created: false };
    }

    if (!hold.is_live) throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired');
    if (await repo.hasActiveBooking(trx, hold.id)) {
      throw new AppError(409, 'BOOKING_ALREADY_EXISTS', 'This hold already has a booking');
    }

    const showtime = await repo.findShowtime(trx, hold.showtime_id);
    if (!showtime || showtime.state !== 'on_sale' || !showtime.is_future) {
      throw new AppError(409, 'SHOWTIME_NOT_BOOKABLE', 'Showtime is not open for booking');
    }

    const seats = await repo.listHeldSeats(trx, hold.id);
    if (seats.length < 1 || seats.length > env.MAX_BOOKING_SEATS) {
      throw new AppError(
        422,
        'INVALID_SEAT_COUNT',
        `A booking needs 1 to ${env.MAX_BOOKING_SEATS} seats`,
      );
    }
    const coupleCounts = new Map<string, number>();
    for (const seat of seats) {
      if (seat.couple_pair_id) {
        coupleCounts.set(seat.couple_pair_id, (coupleCounts.get(seat.couple_pair_id) ?? 0) + 1);
      }
    }
    if ([...coupleCounts.values()].some((count) => count !== 2)) {
      throw new AppError(422, 'COUPLE_PAIR_INCOMPLETE', 'Couple seats must be booked as a pair');
    }

    const prices = await repo.seatPrices(trx, hold.showtime_id);
    const seatRows = seats.map((seat) => {
      const price = prices.get(seat.seat_type);
      if (price === undefined) {
        throw new AppError(409, 'PRICE_NOT_CONFIGURED', `No ticket price for ${seat.seat_type}`);
      }
      return {
        showtime_id: hold.showtime_id,
        seat_id: seat.seat_id,
        unit_price_vnd: price,
      };
    });

    const concessions = await repo.findConcessions(
      trx,
      input.concessions.map((c) => c.concessionId),
    );
    const concessionRows = input.concessions.map((item) => {
      const concession = concessions.find((c) => c.id === item.concessionId);
      if (!concession?.is_available) {
        throw new AppError(422, 'CONCESSION_UNAVAILABLE', 'A concession is not available');
      }
      return {
        concession_id: item.concessionId,
        quantity: item.quantity,
        unit_price_vnd: Number(concession.unit_price_vnd),
      };
    });

    const totalVnd =
      seatRows.reduce((sum, s) => sum + s.unit_price_vnd, 0) +
      concessionRows.reduce((sum, c) => sum + c.unit_price_vnd * c.quantity, 0);

    if (!userId) {
      throw new AppError(401, 'UNAUTHORIZED', 'Customer authentication is required');
    }
    const booking = await repo.insertBooking(trx, {
      booking_code: newBookingCode(),
      user_id: userId,
      guest_token_hash: null,
      contact_name: input.contact.fullName,
      contact_email: input.contact.email,
      contact_phone: input.contact.phone ?? null,
      hold_group_id: hold.id,
      idempotency_key: idempotencyKey,
      total_vnd: totalVnd,
      expires_at: hold.expires_at,
    });
    await repo.insertBookingSeats(
      trx,
      seatRows.map((row) => ({ ...row, booking_id: booking.id })),
    );
    await repo.insertBookingConcessions(
      trx,
      concessionRows.map((row) => ({ ...row, booking_id: booking.id })),
    );

    return {
      booking: toView(booking),
      created: true,
    };
  });
}

export async function lookupOwnedBooking(
  code: string,
  access: BookingAccess,
): Promise<BookingView> {
  const db = getDb();
  const booking = await repo.findOwnedBookingByCode(db, code.toUpperCase(), access);
  if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  const tickets = await repo.listTickets(db, booking.id);
  return {
    ...toView(booking),
    tickets: tickets.map((t) => ({ id: t.id, seatId: t.seat_id, status: t.status })),
  };
}

export async function cancelBooking(
  bookingId: string,
  access: BookingAccess,
): Promise<BookingView> {
  const db = getDb();

  const { paymentId, totalVnd } = await db.transaction(async (trx) => {
    const booking = await repo.lockOwnedBooking(trx, bookingId, access);
    if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    if (booking.status !== 'confirmed' && booking.status !== 'cancellation_pending') {
      throw new AppError(
        409,
        'BOOKING_NOT_CANCELLABLE',
        'Only confirmed bookings can be cancelled',
      );
    }
    if (!booking.payment_id) {
      throw new AppError(409, 'PAYMENT_NOT_FOUND', 'Booking has no payment to refund');
    }
    // A retry after a failed refund keeps the customer's original, in-time request.
    if (
      booking.status === 'confirmed' &&
      !(await repo.startsAtLeastIn(trx, booking.hold_group_id, env.CANCELLATION_CUTOFF_MINUTES))
    ) {
      throw new AppError(
        409,
        'CANCELLATION_CUTOFF',
        `Bookings cannot be cancelled within ${env.CANCELLATION_CUTOFF_MINUTES} minutes of the showtime`,
      );
    }
    const tickets = await repo.listTickets(trx, booking.id, true);
    if (tickets.some((t) => t.status === 'used')) {
      throw new AppError(409, 'ALREADY_CHECKED_IN', 'A ticket of this booking was already used');
    }
    // Void the tickets under the same lock, so no check-in can slip in before the refund (CT-20).
    await repo.cancelTickets(trx, booking.id);
    await repo.setBookingStatus(trx, booking.id, 'cancellation_pending');
    return { paymentId: booking.payment_id, totalVnd: Number(booking.total_vnd) };
  });

  try {
    await paymentClient.refund(paymentId, {
      bookingId,
      amountVnd: totalVnd,
      reason: 'customer_cancelled',
      idempotencyKey: `cancel-${bookingId}`,
    });
  } catch (err) {
    logger.warn('Refund for booking cancellation failed', {
      bookingId,
      error: err instanceof Error ? err.message : String(err),
    });
    throw new AppError(502, 'REFUND_FAILED', 'Refund could not be processed; please retry');
  }

  return db.transaction(async (trx) => {
    const booking = await repo.lockBooking(trx, bookingId);
    if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    if (booking.status === 'cancelled') return toView(booking);
    await repo.cancelAllocations(trx, bookingId);
    return toView(
      await repo.setBookingStatus(trx, bookingId, 'cancelled', { cancelled_at: trx.fn.now() }),
    );
  });
}

export type PaymentBookingStatus = 'confirmed' | 'refund_pending' | 'payment_failed';

export interface BookingIdentity {
  id: string;
  bookingCode: string;
  userId: string | null;
  status: string;
  totalVnd: number;
  expiresAt: string;
}

/** Internal read for payment-service: who owns the booking, what it costs, can it still be paid. */
export async function getBookingForPayment(bookingId: string): Promise<BookingIdentity> {
  const booking = await getDb()('core.bookings').where({ id: bookingId }).first<repo.BookingRow>();
  if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  return {
    id: booking.id,
    bookingCode: booking.booking_code,
    userId: booking.user_id,
    status: booking.status,
    totalVnd: Number(booking.total_vnd),
    expiresAt: booking.expires_at.toISOString(),
  };
}

/**
 * Applies a verified payment result. A success that cannot be confirmed (hold expired, booking no
 * longer pending, already paid by another payment) never allocates seats; it answers
 * `refund_pending` so payment-service compensates with a refund (no double sale).
 */
export async function applyPaymentResult(
  bookingId: string,
  result: PaymentResultInput,
): Promise<{ bookingId: string; bookingStatus: PaymentBookingStatus }> {
  const bookingStatus = await getDb().transaction(async (trx): Promise<PaymentBookingStatus> => {
    const booking = await repo.lockBooking(trx, bookingId);
    if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');

    // A failed attempt only matters while the booking still waits for payment.
    if (result.status === 'failed') {
      if (booking.status === 'pending_payment') {
        await repo.setBookingStatus(trx, bookingId, 'payment_failed');
      }
      return booking.status === 'confirmed' ? 'confirmed' : 'payment_failed';
    }

    if (booking.status === 'confirmed') {
      return booking.payment_id === result.paymentId ? 'confirmed' : 'refund_pending';
    }
    if (booking.status !== 'pending_payment') return 'refund_pending';
    if (result.amountVnd !== Number(booking.total_vnd)) {
      throw new AppError(409, 'AMOUNT_MISMATCH', 'Paid amount does not match the booking total');
    }

    const hold = await repo.lockHoldGroup(trx, booking.hold_group_id);
    if (!hold?.is_live) {
      await repo.setBookingStatus(trx, bookingId, 'expired');
      return 'refund_pending';
    }

    await repo.setBookingStatus(trx, bookingId, 'confirmed', {
      payment_id: result.paymentId,
      confirmed_at: trx.fn.now(),
    });
    await repo.confirmHold(trx, hold.id);
    const seats = await repo.allocateBookedSeats(trx, bookingId, hold.id);
    await repo.insertTickets(
      trx,
      seats.map((seat) => {
        const id = randomUUID();
        return {
          id,
          booking_id: bookingId,
          showtime_id: seat.showtime_id,
          seat_id: seat.seat_id,
          qr_token_hash: sha256Hex(deriveQrToken(id)),
        };
      }),
    );
    return 'confirmed';
  });

  return { bookingId, bookingStatus };
}
