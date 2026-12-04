import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import type {
  BookingRow,
  CouplePairMemberRow,
  ExpiredSeatHoldCleanupResult,
  SeatAllocationRow,
  SeatHoldGroupRow,
  SeatHoldRow,
  SeatRow,
  SeatType,
  ShowtimeRow,
  TicketPriceRow,
} from './seat-holds.types.js';

type QueryClient = Knex | Knex.Transaction;

export function parseVndAmount(rawAmount: string | number): number {
  const parsed = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new AppError(
      500,
      'INVALID_PRICE_DATA',
      'Configured ticket price is not a valid non-negative integer VND amount.',
    );
  }
  return parsed;
}

export async function findHoldGroupByIdempotency(
  conn: QueryClient,
  ownerRef: string,
  idempotencyKey: string,
): Promise<SeatHoldGroupRow | undefined> {
  return conn('core.seat_hold_groups')
    .select<SeatHoldGroupRow>(
      'id',
      'showtime_id',
      'owner_ref',
      'status',
      'idempotency_key',
      'payload_hash',
      'expires_at',
      'released_at',
      'created_at',
      'updated_at',
      conn.raw('(expires_at <= transaction_timestamp()) AS is_db_expired'),
    )
    .where({
      owner_ref: ownerRef,
      idempotency_key: idempotencyKey,
    })
    .first();
}

export async function findHoldGroupById(
  conn: QueryClient,
  holdGroupId: string,
): Promise<SeatHoldGroupRow | undefined> {
  return conn('core.seat_hold_groups')
    .select<SeatHoldGroupRow>(
      'id',
      'showtime_id',
      'owner_ref',
      'status',
      'idempotency_key',
      'payload_hash',
      'expires_at',
      'released_at',
      'created_at',
      'updated_at',
      conn.raw('(expires_at <= transaction_timestamp()) AS is_db_expired'),
    )
    .where('id', holdGroupId)
    .first();
}

export async function findHoldGroupShowtimeId(
  conn: QueryClient,
  holdGroupId: string,
): Promise<string | null> {
  const row = await conn('core.seat_hold_groups')
    .select<{ showtime_id: string }>('showtime_id')
    .where('id', holdGroupId)
    .first();
  return row ? row.showtime_id : null;
}

export async function lockShowtimeForUpdate(
  trx: Knex.Transaction,
  showtimeId: string,
): Promise<ShowtimeRow | undefined> {
  return trx('core.showtimes')
    .select<ShowtimeRow>('id', 'auditorium_id', 'state', 'starts_at')
    .where('id', showtimeId)
    .forUpdate()
    .first();
}

export async function lockHoldGroupForUpdate(
  trx: Knex.Transaction,
  holdGroupId: string,
): Promise<SeatHoldGroupRow | undefined> {
  return trx('core.seat_hold_groups')
    .select<SeatHoldGroupRow>(
      'id',
      'showtime_id',
      'owner_ref',
      'status',
      'idempotency_key',
      'payload_hash',
      'expires_at',
      'released_at',
      'created_at',
      'updated_at',
      trx.raw('(expires_at <= transaction_timestamp()) AS is_db_expired'),
    )
    .where('id', holdGroupId)
    .forUpdate()
    .first();
}

export async function lockHoldItemsForUpdate(
  trx: Knex.Transaction,
  holdGroupId: string,
  orderByColumn: 'id' | 'seat_id' = 'id',
): Promise<SeatHoldRow[]> {
  return trx('core.seat_holds')
    .select<SeatHoldRow[]>(
      'id',
      'hold_group_id',
      'showtime_id',
      'auditorium_id',
      'seat_id',
      'status',
      'expires_at',
    )
    .where('hold_group_id', holdGroupId)
    .orderBy(orderByColumn, 'asc')
    .forUpdate();
}

export async function fetchHoldItemsAndTotalVnd(
  conn: QueryClient,
  holdGroupId: string,
): Promise<{ seatIds: string[]; totalVnd: number }> {
  const rows = await conn('core.seat_holds as sh')
    .innerJoin('core.seats as s', 'sh.seat_id', 's.id')
    .leftJoin('core.ticket_prices as tp', function joinPrices() {
      this.on('tp.showtime_id', '=', 'sh.showtime_id').andOn('tp.seat_type', '=', 's.seat_type');
    })
    .select<{ seat_id: string; amount_vnd: string | number | null }[]>(
      'sh.seat_id',
      'tp.amount_vnd',
    )
    .where('sh.hold_group_id', holdGroupId)
    .orderBy('sh.seat_id', 'asc');

  const seatIds: string[] = [];
  let totalVnd = 0;

  for (const row of rows) {
    seatIds.push(row.seat_id);
    if (row.amount_vnd === null) {
      throw new AppError(
        422,
        'TICKET_PRICE_NOT_CONFIGURED',
        'Ticket pricing is not configured for one or more selected seat types.',
      );
    }
    const unitPrice = parseVndAmount(row.amount_vnd);
    const nextTotal = totalVnd + unitPrice;
    if (!Number.isSafeInteger(nextTotal)) {
      throw new AppError(500, 'INVALID_PRICE_DATA', 'Total VND exceeds safe integer bounds.');
    }
    totalVnd = nextTotal;
  }

  return { seatIds, totalVnd };
}

export async function expireShowtimeHoldsInTx(
  trx: Knex.Transaction,
  showtimeId: string,
): Promise<void> {
  // Lock expired hold groups deterministically before child seat_holds (lock hierarchy:
  // showtimes -> seat_hold_groups -> seat_holds).
  await trx.raw(
    `
    WITH expired_groups AS (
      SELECT id
      FROM core.seat_hold_groups
      WHERE showtime_id = ?
        AND status = 'active'
        AND expires_at <= transaction_timestamp()
      ORDER BY id ASC
      FOR UPDATE
    ),
    updated_groups AS (
      UPDATE core.seat_hold_groups AS g
      SET status = 'expired',
          updated_at = transaction_timestamp()
      FROM expired_groups AS eg
      WHERE g.id = eg.id
      RETURNING g.id
    )
    UPDATE core.seat_holds AS h
    SET status = 'expired',
        updated_at = transaction_timestamp()
    FROM updated_groups AS ug
    WHERE h.hold_group_id = ug.id
      AND h.status = 'active'
    `,
    [showtimeId],
  );

  // Defensive sweep for any active expired seat_holds row on this showtime.
  await trx.raw(
    `
    WITH remaining_holds AS (
      SELECT id
      FROM core.seat_holds
      WHERE showtime_id = ?
        AND status = 'active'
        AND expires_at <= transaction_timestamp()
      ORDER BY id ASC
      FOR UPDATE
    )
    UPDATE core.seat_holds AS h
    SET status = 'expired',
        updated_at = transaction_timestamp()
    FROM remaining_holds AS rh
    WHERE h.id = rh.id
    `,
    [showtimeId],
  );
}

export async function lockSeatsForUpdate(
  trx: Knex.Transaction,
  sortedSeatIds: string[],
): Promise<SeatRow[]> {
  return trx('core.seats')
    .select<SeatRow[]>('id', 'auditorium_id', 'seat_type', 'couple_pair_id', 'is_active')
    .whereIn('id', sortedSeatIds)
    .orderBy('id', 'asc')
    .forUpdate();
}

export async function findCouplePairMembers(
  trx: Knex.Transaction,
  auditoriumId: string,
  pairIds: string[],
): Promise<CouplePairMemberRow[]> {
  if (pairIds.length === 0) {
    return [];
  }

  return trx('core.seats')
    .select<CouplePairMemberRow[]>('id', 'couple_pair_id', 'is_active')
    .where('auditorium_id', auditoriumId)
    .whereIn('couple_pair_id', pairIds)
    .orderBy('id', 'asc');
}

export async function hasActiveSeatAllocationConflict(
  trx: Knex.Transaction,
  showtimeId: string,
  sortedSeatIds: string[],
): Promise<boolean> {
  const row = await trx('core.seat_allocations')
    .select<{ id: string }>('id')
    .where('showtime_id', showtimeId)
    .whereIn('seat_id', sortedSeatIds)
    .andWhere('status', 'active')
    .first();
  return row !== undefined;
}

export async function hasActiveSeatHoldConflict(
  trx: Knex.Transaction,
  showtimeId: string,
  sortedSeatIds: string[],
): Promise<boolean> {
  const row = await trx('core.seat_holds')
    .select<{ id: string }>('id')
    .where('showtime_id', showtimeId)
    .whereIn('seat_id', sortedSeatIds)
    .andWhere('status', 'active')
    .andWhereRaw('expires_at > transaction_timestamp()')
    .first();
  return row !== undefined;
}

export async function fetchTicketPriceMap(
  trx: Knex.Transaction,
  showtimeId: string,
): Promise<Map<SeatType, number>> {
  const rows = await trx('core.ticket_prices')
    .select<TicketPriceRow[]>('seat_type', 'amount_vnd')
    .where('showtime_id', showtimeId);

  const map = new Map<SeatType, number>();
  for (const row of rows) {
    map.set(row.seat_type, parseVndAmount(row.amount_vnd));
  }
  return map;
}

export async function insertHoldGroupAndItems(
  trx: Knex.Transaction,
  params: {
    showtimeId: string;
    auditoriumId: string;
    ownerRef: string;
    idempotencyKey: string;
    payloadHash: string;
    sortedSeatIds: string[];
    ttlSeconds: number;
  },
): Promise<{
  id: string;
  showtimeId: string;
  status: 'active';
  expiresAt: Date | string;
}> {
  const result = await trx.raw<{
    rows: Array<{
      id: string;
      showtime_id: string;
      status: 'active';
      expires_at: Date | string;
      created_at: Date | string;
    }>;
  }>(
    `
    INSERT INTO core.seat_hold_groups (
      showtime_id,
      owner_ref,
      status,
      idempotency_key,
      payload_hash,
      expires_at,
      released_at,
      created_at,
      updated_at
    )
    VALUES (
      ?,
      ?,
      'active',
      ?,
      ?,
      transaction_timestamp() + make_interval(secs => ?),
      NULL,
      transaction_timestamp(),
      transaction_timestamp()
    )
    RETURNING id, showtime_id, status, expires_at, created_at
    `,
    [
      params.showtimeId,
      params.ownerRef,
      params.idempotencyKey,
      params.payloadHash,
      params.ttlSeconds,
    ],
  );

  const insertedGroup = result.rows[0];
  if (!insertedGroup) {
    throw new AppError(500, 'HOLD_CREATION_FAILED', 'Failed to persist seat hold group.');
  }

  const itemRows = params.sortedSeatIds.map((seatId) => ({
    hold_group_id: insertedGroup.id,
    showtime_id: params.showtimeId,
    auditorium_id: params.auditoriumId,
    seat_id: seatId,
    status: 'active',
    expires_at: insertedGroup.expires_at,
    created_at: insertedGroup.created_at,
    updated_at: insertedGroup.created_at,
  }));

  await trx('core.seat_holds').insert(itemRows);

  return {
    id: insertedGroup.id,
    showtimeId: insertedGroup.showtime_id,
    status: insertedGroup.status,
    expiresAt: insertedGroup.expires_at,
  };
}

export async function lockBookingForUpdate(
  trx: Knex.Transaction,
  bookingId: string,
): Promise<BookingRow | undefined> {
  return trx('core.bookings')
    .select<BookingRow>('id', 'hold_group_id', 'user_id', 'guest_token_hash', 'status')
    .where('id', bookingId)
    .forUpdate()
    .first();
}

export async function findActiveAllocationsForSeats(
  trx: Knex.Transaction,
  showtimeId: string,
  seatIds: string[],
): Promise<SeatAllocationRow[]> {
  return trx('core.seat_allocations')
    .select<SeatAllocationRow[]>(
      'id',
      'showtime_id',
      'seat_id',
      'booking_id',
      'hold_group_id',
      'status',
    )
    .where('showtime_id', showtimeId)
    .whereIn('seat_id', seatIds)
    .andWhere('status', 'active');
}

export async function markHoldConfirmedAndInsertAllocations(
  trx: Knex.Transaction,
  params: {
    holdGroupId: string;
    bookingId: string;
    holdItems: SeatHoldRow[];
  },
): Promise<void> {
  await trx('core.seat_hold_groups')
    .where('id', params.holdGroupId)
    .update({
      status: 'confirmed',
      updated_at: trx.raw('transaction_timestamp()'),
    });

  await trx('core.seat_holds')
    .where('hold_group_id', params.holdGroupId)
    .andWhere('status', 'active')
    .update({
      status: 'confirmed',
      updated_at: trx.raw('transaction_timestamp()'),
    });

  const allocations = params.holdItems.map((item) => ({
    showtime_id: item.showtime_id,
    auditorium_id: item.auditorium_id,
    seat_id: item.seat_id,
    booking_id: params.bookingId,
    hold_group_id: params.holdGroupId,
    status: 'active',
    confirmed_at: trx.raw('transaction_timestamp()'),
    cancelled_at: null,
    created_at: trx.raw('transaction_timestamp()'),
    updated_at: trx.raw('transaction_timestamp()'),
  }));

  await trx('core.seat_allocations').insert(allocations);
}

export async function markHoldReleased(
  trx: Knex.Transaction,
  holdGroupId: string,
): Promise<void> {
  await trx('core.seat_hold_groups')
    .where('id', holdGroupId)
    .update({
      status: 'released',
      released_at: trx.raw('transaction_timestamp()'),
      updated_at: trx.raw('transaction_timestamp()'),
    });

  await trx('core.seat_holds')
    .where('hold_group_id', holdGroupId)
    .andWhere('status', 'active')
    .update({
      status: 'released',
      updated_at: trx.raw('transaction_timestamp()'),
    });
}

export async function expireStaleHoldsSkipLocked(
  trx: Knex.Transaction,
): Promise<ExpiredSeatHoldCleanupResult> {
  const groupCleanup = await trx.raw<{
    rows: Array<{ expired_group_count: number; expired_hold_count: number }>;
  }>(`
    WITH expired_groups AS (
      SELECT id
      FROM core.seat_hold_groups
      WHERE status = 'active'
        AND expires_at <= transaction_timestamp()
      ORDER BY id ASC
      FOR UPDATE SKIP LOCKED
    ),
    updated_groups AS (
      UPDATE core.seat_hold_groups AS g
      SET status = 'expired',
          updated_at = transaction_timestamp()
      FROM expired_groups AS eg
      WHERE g.id = eg.id
      RETURNING g.id
    ),
    updated_holds AS (
      UPDATE core.seat_holds AS h
      SET status = 'expired',
          updated_at = transaction_timestamp()
      FROM updated_groups AS ug
      WHERE h.hold_group_id = ug.id
        AND h.status = 'active'
      RETURNING h.id
    )
    SELECT
      (SELECT count(*)::int FROM updated_groups) AS expired_group_count,
      (SELECT count(*)::int FROM updated_holds) AS expired_hold_count
  `);

  const extraHoldCleanup = await trx.raw<{
    rows: Array<{ extra_hold_count: number }>;
  }>(`
    WITH remaining_holds AS (
      SELECT id
      FROM core.seat_holds
      WHERE status = 'active'
        AND expires_at <= transaction_timestamp()
      ORDER BY id ASC
      FOR UPDATE SKIP LOCKED
    ),
    updated_remaining AS (
      UPDATE core.seat_holds AS h
      SET status = 'expired',
          updated_at = transaction_timestamp()
      FROM remaining_holds AS rh
      WHERE h.id = rh.id
      RETURNING h.id
    )
    SELECT count(*)::int AS extra_hold_count FROM updated_remaining
  `);

  const groupRow = groupCleanup.rows[0];
  const extraRow = extraHoldCleanup.rows[0];

  return {
    expiredGroupCount: groupRow?.expired_group_count ?? 0,
    expiredHoldCount: (groupRow?.expired_hold_count ?? 0) + (extraRow?.extra_hold_count ?? 0),
  };
}
