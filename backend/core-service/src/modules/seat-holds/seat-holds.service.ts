import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import {
  extractPgError,
  isTransientPgError,
  throwMappedPgError,
} from '../../common/errors/pgErrors.js';
import { getDb, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  expireShowtimeHoldsInTx,
  expireStaleHoldsSkipLocked,
  fetchHoldItemsAndTotalVnd,
  fetchTicketPriceMap,
  findActiveAllocationsForSeats,
  findCouplePairMembers,
  findHoldGroupById,
  findHoldGroupByIdempotency,
  findHoldGroupShowtimeId,
  hasActiveSeatAllocationConflict,
  hasActiveSeatHoldConflict,
  insertHoldGroupAndItems,
  lockBookingForUpdate,
  lockHoldGroupForUpdate,
  lockHoldItemsForUpdate,
  lockSeatsForUpdate,
  lockShowtimeForUpdate,
  markHoldConfirmedAndInsertAllocations,
  markHoldReleased,
} from './seat-holds.repository.js';
import type {
  BookingRow,
  ConfirmSeatHoldForBookingInput,
  CreateSeatHoldInput,
  CreateSeatHoldResult,
  ExpiredSeatHoldCleanupResult,
  SeatHoldConfirmationDto,
  SeatHoldDto,
  SeatHoldGroupRow,
} from './seat-holds.types.js';

type QueryClient = Knex | Knex.Transaction;

const MAX_TRANSIENT_RETRIES = 2;

function toUtcIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isExpiredAgainstDbNow(group: Pick<SeatHoldGroupRow, 'status' | 'is_db_expired'>): boolean {
  return group.status === 'expired' || (group.status === 'active' && Boolean(group.is_db_expired));
}

function deriveBookingOwnerRef(
  booking: Pick<BookingRow, 'user_id' | 'guest_token_hash'>,
): string | null {
  if (booking.user_id) {
    return `user:${booking.user_id.toLowerCase()}`;
  }
  if (booking.guest_token_hash) {
    const normalizedHash = booking.guest_token_hash.toLowerCase();
    return normalizedHash.startsWith('guest:') ? normalizedHash : `guest:${normalizedHash}`;
  }
  return null;
}

export function computeSeatHoldPayloadHash(showtimeId: string, seatIds: readonly string[]): string {
  const canonicalPayload = {
    showtimeId: showtimeId.toLowerCase(),
    seatIds: [...seatIds].map((id) => id.toLowerCase()).sort(),
  };
  return createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
}

async function withTransientPgRetry<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (isTransientPgError(err) && attempt < MAX_TRANSIENT_RETRIES) {
        attempt += 1;
        continue;
      }
      throw err;
    }
  }
}

async function resolveIdempotentHoldResult(
  conn: QueryClient,
  group: SeatHoldGroupRow,
  expectedPayloadHash: string,
): Promise<CreateSeatHoldResult> {
  if (group.payload_hash !== expectedPayloadHash) {
    throw new AppError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'Idempotency key was already used with a different seat hold payload.',
    );
  }

  if (group.status === 'released') {
    throw new AppError(409, 'HOLD_ALREADY_RELEASED', 'Seat hold has already been released.');
  }

  if (isExpiredAgainstDbNow(group)) {
    throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired.');
  }

  const { seatIds, totalVnd } = await fetchHoldItemsAndTotalVnd(conn, group.id);
  return {
    hold: {
      id: group.id,
      showtimeId: group.showtime_id,
      seatIds,
      status: group.status,
      expiresAt: toUtcIso(group.expires_at),
      totalVnd,
    },
    created: false,
  };
}

/**
 * Transactional boundary shared by SH-03 HTTP confirmation and BO-01 booking confirmation.
 * Acquires locks in strict acyclic order:
 *   core.bookings -> core.showtimes -> core.seat_hold_groups -> core.seat_holds
 */
export async function confirmSeatHoldForBookingInTx(
  trx: Knex.Transaction,
  input: ConfirmSeatHoldForBookingInput,
): Promise<SeatHoldConfirmationDto> {
  const isService = input.isService === true;
  if (!isService && (!input.ownerRef || input.ownerRef.trim().length === 0)) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'Owner reference or service authorization is required to confirm a seat hold.',
    );
  }

  // 1. Lock booking first (strict acyclic lock hierarchy)
  const booking = await lockBookingForUpdate(trx, input.bookingId);
  if (!booking) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking was not found.');
  }
  if (booking.hold_group_id.toLowerCase() !== input.holdGroupId.toLowerCase()) {
    throw new AppError(
      409,
      'HOLD_BOOKING_MISMATCH',
      'Booking does not belong to the specified seat hold.',
    );
  }
  if (booking.status !== 'pending_payment' && booking.status !== 'confirmed') {
    throw new AppError(
      409,
      'BOOKING_INVALID_STATE',
      'Booking is not in a confirmable state.',
    );
  }

  // 2. Resolve showtime_id without locking seat_hold_groups first, then lock showtime -> hold_group -> hold_items
  const showtimeId = await findHoldGroupShowtimeId(trx, input.holdGroupId);
  if (!showtimeId) {
    throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold was not found.');
  }

  const showtime = await lockShowtimeForUpdate(trx, showtimeId);
  if (!showtime) {
    throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
  }

  const holdGroup = await lockHoldGroupForUpdate(trx, input.holdGroupId);
  if (!holdGroup) {
    throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold was not found.');
  }

  if (!isService && holdGroup.owner_ref !== input.ownerRef) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You do not have permission to confirm this seat hold.',
    );
  }

  const bookingOwnerRef = deriveBookingOwnerRef(booking);
  if (bookingOwnerRef === null || bookingOwnerRef !== holdGroup.owner_ref.toLowerCase()) {
    throw new AppError(
      409,
      'HOLD_BOOKING_MISMATCH',
      'Booking owner does not match seat hold owner.',
    );
  }

  const holdItems = await lockHoldItemsForUpdate(trx, holdGroup.id, 'seat_id');
  if (holdItems.length === 0) {
    throw new AppError(409, 'HOLD_EMPTY', 'Seat hold contains no seats.');
  }

  // 3. Evaluate hold lifecycle status against PostgreSQL transaction_timestamp()
  if (holdGroup.status === 'released') {
    throw new AppError(409, 'HOLD_ALREADY_RELEASED', 'Seat hold has already been released.');
  }

  if (isExpiredAgainstDbNow(holdGroup)) {
    throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired.');
  }

  const seatIds = holdItems.map((item) => item.seat_id);
  const normalizedBookingId = booking.id.toLowerCase();

  // 4. Idempotent CT-06 handling when already confirmed for the same bookingId
  if (holdGroup.status === 'confirmed') {
    const activeAllocations = await findActiveAllocationsForSeats(
      trx,
      holdGroup.showtime_id,
      seatIds,
    );
    const allocatedSeatMap = new Map(activeAllocations.map((alloc) => [alloc.seat_id, alloc]));

    const allOwnedBySameBooking =
      seatIds.length === allocatedSeatMap.size &&
      seatIds.every(
        (seatId) => allocatedSeatMap.get(seatId)?.booking_id.toLowerCase() === normalizedBookingId,
      );

    if (!allOwnedBySameBooking) {
      throw new AppError(
        409,
        'HOLD_ALREADY_CONFIRMED',
        'Seat hold has already been confirmed for another booking.',
      );
    }

    const { totalVnd } = await fetchHoldItemsAndTotalVnd(trx, holdGroup.id);
    return {
      id: holdGroup.id,
      showtimeId: holdGroup.showtime_id,
      bookingId: booking.id,
      seatIds,
      status: 'confirmed',
      expiresAt: toUtcIso(holdGroup.expires_at),
      totalVnd,
    };
  }

  // 5. Active & unexpired: validate showtime state & absence of conflicting active allocations
  if (showtime.state === 'cancelled' || showtime.state === 'completed') {
    throw new AppError(
      409,
      'SHOWTIME_NOT_CONFIRMABLE',
      'Cannot confirm a seat hold for a cancelled or completed showtime.',
    );
  }

  const existingAllocations = await findActiveAllocationsForSeats(
    trx,
    holdGroup.showtime_id,
    seatIds,
  );
  if (existingAllocations.length > 0) {
    throw new AppError(
      409,
      'SEAT_UNAVAILABLE',
      'One or more selected seats have already been sold.',
    );
  }

  await markHoldConfirmedAndInsertAllocations(trx, {
    holdGroupId: holdGroup.id,
    bookingId: booking.id,
    holdItems,
  });

  const { totalVnd } = await fetchHoldItemsAndTotalVnd(trx, holdGroup.id);
  return {
    id: holdGroup.id,
    showtimeId: holdGroup.showtime_id,
    bookingId: booking.id,
    seatIds,
    status: 'confirmed',
    expiresAt: toUtcIso(holdGroup.expires_at),
    totalVnd,
  };
}

export async function cleanupExpiredSeatHolds(
  db?: Knex,
): Promise<ExpiredSeatHoldCleanupResult> {
  try {
    return await withTransientPgRetry(() =>
      withTransaction(async (trx) => expireStaleHoldsSkipLocked(trx), db ? { db } : {}),
    );
  } catch (err) {
    throwMappedPgError(err);
  }
}

export class SeatHoldsService {
  constructor(private readonly dbProvider: () => Knex = getDb) {}

  async createSeatHold(input: CreateSeatHoldInput): Promise<CreateSeatHoldResult> {
    const db = this.dbProvider();
    const showtimeId = input.showtimeId.toLowerCase();
    const sortedSeatIds = [...input.seatIds].map((id) => id.toLowerCase()).sort();
    const idempotencyKey = input.idempotencyKey.trim();
    const payloadHash = computeSeatHoldPayloadHash(showtimeId, sortedSeatIds);

    // Pre-transaction idempotency fast path
    const existingPreTx = await findHoldGroupByIdempotency(db, input.ownerRef, idempotencyKey);
    if (existingPreTx) {
      return resolveIdempotentHoldResult(db, existingPreTx, payloadHash);
    }

    try {
      return await withTransientPgRetry(() =>
        withTransaction(
          async (trx) => {
            // 1. Lock showtime row (strict lock order: showtimes -> seat_hold_groups -> seat_holds -> seats)
            const showtime = await lockShowtimeForUpdate(trx, showtimeId);
            if (!showtime) {
              throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime was not found.');
            }
            if (showtime.state !== 'on_sale') {
              throw new AppError(
                409,
                'SHOWTIME_NOT_ON_SALE',
                'Showtime is not currently on sale.',
              );
            }

            // 2. Re-check idempotency in-transaction (handles concurrent same-showtime retries)
            const existingInTx = await findHoldGroupByIdempotency(
              trx,
              input.ownerRef,
              idempotencyKey,
            );
            if (existingInTx) {
              return resolveIdempotentHoldResult(trx, existingInTx, payloadHash);
            }

            // 3. Sweep expired active holds on this showtime before checking seat availability
            await expireShowtimeHoldsInTx(trx, showtimeId);

            // 4. Lock target seats in deterministic order (ORDER BY id ASC FOR UPDATE)
            const seatRows = await lockSeatsForUpdate(trx, sortedSeatIds);
            if (seatRows.length !== sortedSeatIds.length) {
              throw new AppError(
                422,
                'SEAT_NOT_FOUND',
                'One or more selected seats do not exist.',
              );
            }

            for (const seat of seatRows) {
              if (seat.auditorium_id !== showtime.auditorium_id) {
                throw new AppError(
                  422,
                  'SEAT_WRONG_AUDITORIUM',
                  'One or more selected seats do not belong to the showtime auditorium.',
                );
              }
              if (!seat.is_active) {
                throw new AppError(
                  422,
                  'SEAT_INACTIVE',
                  'One or more selected seats are inactive and cannot be held.',
                );
              }
            }

            // 5. Validate couple-seat completeness transactionally
            const requestedSeatSet = new Set(sortedSeatIds);
            const pairIds = [
              ...new Set(
                seatRows
                  .map((seat) => seat.couple_pair_id)
                  .filter((pairId): pairId is string => pairId !== null),
              ),
            ];

            if (pairIds.length > 0) {
              const pairMembers = await findCouplePairMembers(
                trx,
                showtime.auditorium_id,
                pairIds,
              );
              const membersByPair = new Map<string, typeof pairMembers>();
              for (const member of pairMembers) {
                const list = membersByPair.get(member.couple_pair_id) ?? [];
                list.push(member);
                membersByPair.set(member.couple_pair_id, list);
              }

              for (const pairId of pairIds) {
                const members = membersByPair.get(pairId) ?? [];
                if (members.length < 2) {
                  throw new AppError(
                    422,
                    'INCOMPLETE_COUPLE_PAIR',
                    'Couple seats must be selected as complete pairs.',
                  );
                }
                for (const member of members) {
                  if (!requestedSeatSet.has(member.id.toLowerCase())) {
                    throw new AppError(
                      422,
                      'INCOMPLETE_COUPLE_PAIR',
                      'Couple seats must be selected as complete pairs.',
                    );
                  }
                  if (!member.is_active) {
                    throw new AppError(
                      422,
                      'SEAT_INACTIVE',
                      'One or more seats in the selected couple pair are inactive.',
                    );
                  }
                }
              }
            }

            // 6. Verify no active seat allocations or unexpired active seat holds exist
            if (await hasActiveSeatAllocationConflict(trx, showtimeId, sortedSeatIds)) {
              throw new AppError(
                409,
                'SEAT_UNAVAILABLE',
                'One or more selected seats have already been sold.',
              );
            }

            if (await hasActiveSeatHoldConflict(trx, showtimeId, sortedSeatIds)) {
              throw new AppError(
                409,
                'SEAT_UNAVAILABLE',
                'One or more selected seats are currently held.',
              );
            }

            // 7. Compute server-side integer VND total from core.ticket_prices
            const priceMap = await fetchTicketPriceMap(trx, showtimeId);
            let totalVnd = 0;
            for (const seat of seatRows) {
              const unitPrice = priceMap.get(seat.seat_type);
              if (unitPrice === undefined) {
                throw new AppError(
                  422,
                  'TICKET_PRICE_NOT_CONFIGURED',
                  `Ticket price is not configured for seat type '${seat.seat_type}'.`,
                );
              }
              const nextTotal = totalVnd + unitPrice;
              if (!Number.isSafeInteger(nextTotal)) {
                throw new AppError(
                  500,
                  'INVALID_PRICE_DATA',
                  'Total VND exceeds safe integer bounds.',
                );
              }
              totalVnd = nextTotal;
            }

            // 8. Persist hold group and items with exact server-clock 300s TTL
            const inserted = await insertHoldGroupAndItems(trx, {
              showtimeId,
              auditoriumId: showtime.auditorium_id,
              ownerRef: input.ownerRef,
              idempotencyKey,
              payloadHash,
              sortedSeatIds,
              ttlSeconds: env.SEAT_HOLD_TTL_SECONDS,
            });

            return {
              hold: {
                id: inserted.id,
                showtimeId: inserted.showtimeId,
                seatIds: sortedSeatIds,
                status: 'active',
                expiresAt: toUtcIso(inserted.expiresAt),
                totalVnd,
              },
              created: true,
            };
          },
          { db },
        ),
      );
    } catch (err) {
      // Handle cross-showtime concurrent idempotency race cleanly after rollback
      const pgErr = extractPgError(err);
      if (pgErr?.code === '23505' && pgErr.constraint === 'uq_hold_idempotency') {
        const existingAfterConflict = await findHoldGroupByIdempotency(
          db,
          input.ownerRef,
          idempotencyKey,
        );
        if (existingAfterConflict) {
          return resolveIdempotentHoldResult(db, existingAfterConflict, payloadHash);
        }
      }
      throwMappedPgError(err);
    }
  }

  async getSeatHoldById(holdGroupId: string, ownerRef: string): Promise<SeatHoldDto> {
    const db = this.dbProvider();
    const group = await findHoldGroupById(db, holdGroupId);
    if (!group) {
      throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold was not found.');
    }

    if (group.owner_ref !== ownerRef) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this seat hold.');
    }

    if (isExpiredAgainstDbNow(group)) {
      throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired.');
    }

    const { seatIds, totalVnd } = await fetchHoldItemsAndTotalVnd(db, group.id);
    return {
      id: group.id,
      showtimeId: group.showtime_id,
      seatIds,
      status: group.status,
      expiresAt: toUtcIso(group.expires_at),
      totalVnd,
    };
  }

  async confirmSeatHold(input: ConfirmSeatHoldForBookingInput): Promise<SeatHoldConfirmationDto> {
    const db = this.dbProvider();
    try {
      return await withTransientPgRetry(() =>
        withTransaction((trx) => confirmSeatHoldForBookingInTx(trx, input), { db }),
      );
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  async releaseSeatHold(holdGroupId: string, ownerRef: string): Promise<void> {
    const db = this.dbProvider();
    const showtimeId = await findHoldGroupShowtimeId(db, holdGroupId);
    if (!showtimeId) {
      throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold was not found.');
    }

    try {
      await withTransientPgRetry(() =>
        withTransaction(
          async (trx) => {
            // Strict lock order: showtimes -> seat_hold_groups -> seat_holds
            await lockShowtimeForUpdate(trx, showtimeId);

            const group = await lockHoldGroupForUpdate(trx, holdGroupId);
            if (!group) {
              throw new AppError(404, 'HOLD_NOT_FOUND', 'Seat hold was not found.');
            }

            if (group.owner_ref !== ownerRef) {
              throw new AppError(
                403,
                'FORBIDDEN',
                'You do not have permission to release this seat hold.',
              );
            }

            if (group.status === 'released') {
              return;
            }

            if (group.status === 'confirmed') {
              throw new AppError(
                409,
                'HOLD_ALREADY_CONFIRMED',
                'Confirmed seat hold cannot be released.',
              );
            }

            if (isExpiredAgainstDbNow(group)) {
              throw new AppError(410, 'HOLD_EXPIRED', 'Seat hold has expired.');
            }

            await lockHoldItemsForUpdate(trx, group.id, 'id');
            await markHoldReleased(trx, group.id);
          },
          { db },
        ),
      );
    } catch (err) {
      throwMappedPgError(err);
    }
  }

  async cleanupExpiredHolds(): Promise<ExpiredSeatHoldCleanupResult> {
    return cleanupExpiredSeatHolds(this.dbProvider());
  }
}

export const seatHoldsService = new SeatHoldsService();
