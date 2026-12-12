import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { throwMappedPgError } from '../../common/errors/pgErrors.js';
import { env } from '../../config/env.js';
import { getDb } from '../../config/database.js';
import { sha256Hex } from '../bookings/bookings.identity.js';
import { type CheckinsRepository, checkinsRepository } from './checkins.repository.js';
import type {
  CheckinInput,
  VerifyCheckinInput,
} from './checkins.schemas.js';
import type {
  CheckinRecordResult,
  CheckinVerificationResult,
  ShowtimeAttendeeItem,
  ShowtimeSummaryRow,
  StaffActor,
  TicketCheckinLookupRow,
} from './checkins.types.js';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export class CheckinsService {
  constructor(
    private readonly repo: CheckinsRepository = checkinsRepository,
    private readonly dbProvider: () => Knex = getDb,
  ) {}

  private assertCinemaScope(actor: StaffActor, targetCinemaId: string): void {
    if (actor.roles.includes('admin')) {
      return;
    }
    if (!actor.cinemaId || actor.cinemaId !== targetCinemaId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You are not authorized to check in tickets for this cinema.',
      );
    }
  }

  private isWithinCheckinWindow(startsAt: Date | string, now: Date): { ok: boolean; reason?: string } {
    const startMs = new Date(startsAt).getTime();
    const nowMs = now.getTime();
    const earlyMs = env.CHECKIN_EARLY_MINUTES * 60 * 1000;
    const lateMs = env.CHECKIN_LATE_MINUTES * 60 * 1000;

    if (nowMs < startMs - earlyMs) {
      return {
        ok: false,
        reason: `Check-in opens ${env.CHECKIN_EARLY_MINUTES} minutes before showtime.`,
      };
    }
    if (nowMs > startMs + lateMs) {
      return {
        ok: false,
        reason: `Check-in window closed ${env.CHECKIN_LATE_MINUTES} minutes after showtime start.`,
      };
    }
    return { ok: true };
  }

  private evaluateTicket(
    row: TicketCheckinLookupRow,
    requestedShowtimeId: string,
    now: Date,
  ): { valid: boolean; reason: string; statusCode?: number; code?: string } {
    if (row.showtime_id !== requestedShowtimeId) {
      return {
        valid: false,
        reason: 'Ticket does not belong to the selected showtime.',
        statusCode: 409,
        code: 'SHOWTIME_MISMATCH',
      };
    }
    if (row.booking_status !== 'confirmed') {
      return {
        valid: false,
        reason: `Booking is not confirmed (status: ${row.booking_status}).`,
        statusCode: 409,
        code: 'BOOKING_NOT_CONFIRMED',
      };
    }
    if (row.ticket_status === 'cancelled') {
      return {
        valid: false,
        reason: 'Ticket has been cancelled.',
        statusCode: 409,
        code: 'TICKET_CANCELLED',
      };
    }
    if (row.checkin_id !== null || row.ticket_status === 'used') {
      return {
        valid: false,
        reason: 'Ticket has already been checked in.',
        statusCode: 409,
        code: 'ALREADY_CHECKED_IN',
      };
    }

    const windowCheck = this.isWithinCheckinWindow(row.showtime_starts_at, now);
    if (!windowCheck.ok) {
      return {
        valid: false,
        reason: windowCheck.reason ?? 'Outside check-in time window.',
        statusCode: 409,
        code: 'CHECKIN_OUTSIDE_WINDOW',
      };
    }

    return { valid: true, reason: 'Ticket is valid for check-in.' };
  }

  async verifyCheckin(
    input: VerifyCheckinInput,
    actor: StaffActor,
    now: Date = new Date(),
  ): Promise<CheckinVerificationResult> {
    const db = this.dbProvider();

    const showtime = await this.repo.findShowtimeById(db, input.showtimeId);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found.');
    }
    this.assertCinemaScope(actor, showtime.cinema_id);

    const qrHash = sha256Hex(input.qrCode);
    const ticket = await this.repo.findTicketByQrHash(db, qrHash, false);
    if (!ticket) {
      return {
        ticketId: NIL_UUID,
        valid: false,
        reason: 'QR code does not match any issued ticket.',
      };
    }

    this.assertCinemaScope(actor, ticket.cinema_id);

    const evaluation = this.evaluateTicket(ticket, input.showtimeId, now);
    return {
      ticketId: ticket.ticket_id,
      valid: evaluation.valid,
      reason: evaluation.reason,
      bookingCode: ticket.booking_code,
      customerName: ticket.customer_name,
      seatLabel: `${ticket.row_label}${ticket.seat_number}`,
      seatType: ticket.seat_type,
      movieTitle: ticket.movie_title,
      checkedInAt: ticket.checked_in_at
        ? new Date(ticket.checked_in_at).toISOString()
        : null,
    };
  }

  async checkinTicket(
    input: CheckinInput,
    actor: StaffActor,
    now: Date = new Date(),
  ): Promise<CheckinRecordResult> {
    const db = this.dbProvider();

    const showtime = await this.repo.findShowtimeById(db, input.showtimeId);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found.');
    }
    this.assertCinemaScope(actor, showtime.cinema_id);

    const qrHash = sha256Hex(input.qrCode);

    try {
      return await db.transaction(async (trx) => {
        const ticket = await this.repo.findTicketByQrHash(trx, qrHash, true);
        if (!ticket) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found for provided QR code.');
        }

        this.assertCinemaScope(actor, ticket.cinema_id);

        const evaluation = this.evaluateTicket(ticket, input.showtimeId, now);
        if (!evaluation.valid) {
          throw new AppError(
            evaluation.statusCode ?? 409,
            evaluation.code ?? 'CHECKIN_REJECTED',
            evaluation.reason,
          );
        }

        const inserted = await this.repo.insertCheckin(trx, {
          ticketId: ticket.ticket_id,
          staffId: actor.userId,
          showtimeId: input.showtimeId,
        });

        await this.repo.markTicketUsed(trx, ticket.ticket_id);

        await this.repo.insertAuditLog(trx, {
          actorId: actor.userId,
          action: 'ticket.checkin',
          targetId: ticket.ticket_id,
          metadata: {
            showtimeId: input.showtimeId,
            cinemaId: ticket.cinema_id,
            bookingCode: ticket.booking_code,
            seatLabel: `${ticket.row_label}${ticket.seat_number}`,
          },
        });

        return {
          ticketId: ticket.ticket_id,
          checkedInAt: new Date(inserted.checked_in_at).toISOString(),
          bookingCode: ticket.booking_code,
          customerName: ticket.customer_name,
          seatLabel: `${ticket.row_label}${ticket.seat_number}`,
          movieTitle: ticket.movie_title,
        };
      });
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  async listShowtimeAttendees(
    showtimeId: string,
    actor: StaffActor,
  ): Promise<{ showtime: ShowtimeSummaryRow; attendees: ShowtimeAttendeeItem[] }> {
    const db = this.dbProvider();
    const showtime = await this.repo.findShowtimeById(db, showtimeId);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found.');
    }

    this.assertCinemaScope(actor, showtime.cinema_id);

    const attendees = await this.repo.listAttendeesByShowtime(db, showtimeId);
    return { showtime, attendees };
  }
}

export const checkinsService = new CheckinsService();
