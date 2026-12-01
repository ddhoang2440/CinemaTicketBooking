import { createHash, createHmac, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signServiceJwt } from '@cinema/shared-utils';
import { errorHandler } from '../src/common/middleware/errorHandler.js';
import { notFoundHandler } from '../src/common/middleware/notFound.js';
import { requestIdMiddleware } from '../src/common/middleware/requestId.js';
import { closeDb, getDb, withTransaction } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import {
  cleanupExpiredSeatHolds,
  confirmSeatHoldForBookingInTx,
  seatHoldsRouter,
} from '../src/modules/seat-holds/index.js';
import { ROLE_IDS } from '../db/seeds/00_roles.js';
import {
  AUDITORIUM_IDS,
  CINEMA_IDS,
  MOVIE_IDS,
  SEAT_PAIR_IDS,
} from '../db/seeds/01_catalog.js';
import {
  initCinemaSchemasAndExtensions,
  startDisposablePg17,
  type DisposablePg17Container,
} from './helpers/pg17-container.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../db/migrations');
const seedsDir = path.resolve(__dirname, '../db/seeds');

function seatId(index: number): string {
  return `50000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signUserJwt(userId: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sig = createHmac('sha256', env.JWT_SECRET).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

function buildSeatHoldsTestApp(): Express {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(requestIdMiddleware);
  app.use('/api/v1/seat-holds', seatHoldsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function createShowtimeFixture(
  db: Knex,
  options: { dayOffset?: number; auditoriumId?: string; cinemaId?: string } = {},
): Promise<string> {
  const showtimeId = randomUUID();
  const dayOffset = options.dayOffset ?? 5;
  const startsAt = new Date(Date.now() + dayOffset * 86_400_000).toISOString();
  const endsAt = new Date(Date.now() + dayOffset * 86_400_000 + 135 * 60_000).toISOString();

  await db('core.showtimes').insert({
    id: showtimeId,
    movie_id: MOVIE_IDS.mai,
    cinema_id: options.cinemaId ?? CINEMA_IDS.hcm_q1,
    auditorium_id: options.auditoriumId ?? AUDITORIUM_IDS.hcm_q1_room1,
    starts_at: startsAt,
    ends_at: endsAt,
    format: '2D',
    state: 'on_sale',
  });

  await db('core.ticket_prices').insert([
    { showtime_id: showtimeId, seat_type: 'standard', amount_vnd: 90_000 },
    { showtime_id: showtimeId, seat_type: 'vip', amount_vnd: 120_000 },
    { showtime_id: showtimeId, seat_type: 'couple', amount_vnd: 140_000 },
  ]);

  return showtimeId;
}

async function createBookingFixture(
  db: Knex,
  params: { holdGroupId: string; userId?: string; guestSessionToken?: string; totalVnd?: number },
): Promise<string> {
  const bookingId = randomUUID();
  const guestTokenHash = params.guestSessionToken
    ? createHash('sha256').update(params.guestSessionToken).digest('hex')
    : null;

  await db('core.bookings').insert({
    id: bookingId,
    booking_code: `BK${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
    user_id: params.userId ?? null,
    guest_token_hash: guestTokenHash,
    contact_name: 'Concurrency Tester',
    contact_email: 'concurrency@cinema.test',
    hold_group_id: params.holdGroupId,
    idempotency_key: `bk-conc-${randomUUID()}`,
    status: 'pending_payment',
    total_vnd: params.totalVnd ?? 90_000,
    expires_at: new Date(Date.now() + 300_000).toISOString(),
  });

  return bookingId;
}

describe('SH-03 Concurrency & Race Conditions — Real PostgreSQL 17 Contention Tests', () => {
  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  let testDbUrl = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const app = buildSeatHoldsTestApp();
  const userIds = Array.from(
    { length: 20 },
    (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, '0')}`,
  );
  let userTokens: string[] = [];

  beforeAll(async () => {
    container = await startDisposablePg17();
    expect(container.port).not.toBe(5432);
    expect(container.containerName).not.toBe('cinema-postgres');

    testDbName = `sh03_concurrency_${Date.now()}`;
    adminClient = new Client({ connectionString: container.adminUrl });
    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE "${testDbName}" TEMPLATE template0`);

    testDbUrl = container.buildDatabaseUrl(testDbName);
    await initCinemaSchemasAndExtensions(testDbUrl);

    testDb = knex({
      client: 'pg',
      connection: testDbUrl,
      searchPath: ['core'],
      migrations: {
        directory: migrationsDir,
        schemaName: 'core',
        tableName: 'knex_migrations',
        extension: 'ts',
      },
      seeds: {
        directory: seedsDir,
        extension: 'ts',
      },
    });

    await testDb.migrate.latest();
    await testDb.seed.run();

    await closeDb();
    process.env.DATABASE_URL = testDbUrl;

    await testDb('core.users').insert(
      userIds.map((id, i) => ({
        id,
        email: `sh03.conc.${i + 1}@cinema.test`,
        password_hash: 'hashed-pw',
        full_name: `SH03 Conc User ${i + 1}`,
        status: 'active',
        role_id: ROLE_IDS.customer,
      })),
    );
    await testDb('core.user_roles').insert(
      userIds.map((id) => ({
        user_id: id,
        role_id: ROLE_IDS.customer,
        cinema_id: null,
      })),
    );

    userTokens = userIds.map((id) => signUserJwt(id));
  }, 120_000);

  afterAll(async () => {
    await closeDb();
    if (previousDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = previousDatabaseUrl;
    }

    await testDb?.destroy();
    if (adminClient && testDbName) {
      await adminClient
        .query(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`)
        .catch(() => undefined);
    }
    await adminClient?.end().catch(() => undefined);
    await container?.stop();
  }, 60_000);

  beforeEach(async () => {
    const db = getDb();
    await db('core.tickets').del();
    await db('core.booking_seats').del();
    await db('core.seat_allocations').del();
    await db('core.bookings').del();
    await db('core.seat_holds').del();
    await db('core.seat_hold_groups').del();
    await db('core.ticket_prices').del();
    await db('core.showtimes').del();
  });

  it('CT-01 & SH-03 #17: 20 concurrent requests competing for 1 seat produce exactly 1 winner (201) and 19 conflicts (409)', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(1);

    const responses = await Promise.all(
      userTokens.map((token, idx) =>
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `ct01-concurrent-${String(idx).padStart(4, '0')}`)
          .send({ showtimeId, seatIds: [targetSeat] }),
      ),
    );

    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
    for (const conflictRes of conflicts) {
      expect(conflictRes.body.error.code).toBe('SEAT_UNAVAILABLE');
    }

    const activeHolds = await db('core.seat_holds').where({
      showtime_id: showtimeId,
      seat_id: targetSeat,
      status: 'active',
    });
    expect(activeHolds).toHaveLength(1);
  }, 60_000);

  it('CT-02: 20 concurrent requests competing for a couple-seat pair produce exactly 1 atomic pair winner and 0 half-pairs', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const pairSeats = await db('core.seats')
      .select<{ id: string }[]>('id')
      .where('couple_pair_id', SEAT_PAIR_IDS.pair1_aud1)
      .orderBy('seat_number', 'asc');
    expect(pairSeats).toHaveLength(2);

    const pairSeatIds = pairSeats.map((s) => s.id);

    const responses = await Promise.all(
      userTokens.map((token, idx) =>
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `ct02-couple-race-${String(idx).padStart(4, '0')}`)
          .send({ showtimeId, seatIds: pairSeatIds }),
      ),
    );

    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
    expect(created[0]?.body.data.seatIds).toHaveLength(2);
    expect(created[0]?.body.data.totalVnd).toBe(280_000);

    const activeHolds = await db('core.seat_holds').where({
      showtime_id: showtimeId,
      status: 'active',
    });
    expect(activeHolds).toHaveLength(2);
    expect(new Set(activeHolds.map((h) => h.hold_group_id)).size).toBe(1);
  }, 60_000);

  it('SH-03 #16: 20 concurrent identical idempotent retries create exactly 1 hold with identical expiresAt, and cross-showtime key races return 409', async () => {
    const db = getDb();
    const showtimeId1 = await createShowtimeFixture(db, { dayOffset: 5 });
    const showtimeId2 = await createShowtimeFixture(db, { dayOffset: 6 });
    const sameKey = 'sh03-idem-race-0001';

    const identicalResponses = await Promise.all(
      Array.from({ length: 20 }, () =>
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${userTokens[0]!}`)
          .set('Idempotency-Key', sameKey)
          .send({ showtimeId: showtimeId1, seatIds: [seatId(2), seatId(3)] }),
      ),
    );

    for (const res of identicalResponses) {
      expect([200, 201]).toContain(res.status);
    }

    const uniqueIds = new Set(identicalResponses.map((r) => r.body.data.id as string));
    const uniqueExpires = new Set(identicalResponses.map((r) => r.body.data.expiresAt as string));
    expect(uniqueIds.size).toBe(1);
    expect(uniqueExpires.size).toBe(1);

    const groups = await db('core.seat_hold_groups').where('owner_ref', `user:${userIds[0]!}`);
    expect(groups).toHaveLength(1);

    // Cross-showtime race with the same Idempotency-Key (hits uq_hold_idempotency 23505 post-TX)
    const crossKey = 'sh03-cross-showtime-race-0002';
    const crossResponses = await Promise.all([
      request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${userTokens[1]!}`)
        .set('Idempotency-Key', crossKey)
        .send({ showtimeId: showtimeId1, seatIds: [seatId(4)] }),
      request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${userTokens[1]!}`)
        .set('Idempotency-Key', crossKey)
        .send({ showtimeId: showtimeId2, seatIds: [seatId(5)] }),
    ]);

    const crossStatuses = crossResponses.map((r) => r.status).sort((a, b) => a - b);
    expect(crossStatuses).toEqual([201, 409]);
    const conflictCross = crossResponses.find((r) => r.status === 409);
    expect(conflictCross?.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  }, 60_000);

  it('SH-03 #18: concurrent overlapping seat sets produce zero partial holds and leave loser non-overlapping seats free', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${userTokens[0]!}`)
        .set('Idempotency-Key', 'overlap-set-a-0001')
        .send({ showtimeId, seatIds: [seatId(1), seatId(2)] }),
      request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${userTokens[1]!}`)
        .set('Idempotency-Key', 'overlap-set-b-0002')
        .send({ showtimeId, seatIds: [seatId(2), seatId(3)] }),
    ]);

    const sortedStatuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([201, 409]);

    const winner = resA.status === 201 ? resA : resB;
    const uncontestedSeat = resA.status === 201 ? seatId(3) : seatId(1);

    const activeRows = await db('core.seat_holds').where({
      showtime_id: showtimeId,
      status: 'active',
    });
    expect(activeRows).toHaveLength(2);
    expect(activeRows.every((r) => r.hold_group_id === winner.body.data.id)).toBe(true);

    // The uncontested seat from the losing request was NOT partially held
    const uncontestedHold = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${userTokens[2]!}`)
      .set('Idempotency-Key', 'overlap-uncontested-0003')
      .send({ showtimeId, seatIds: [uncontestedSeat] });
    expect(uncontestedHold.status).toBe(201);
  }, 60_000);

  it('SH-03 #20: concurrent release vs confirm remains strictly consistent with zero deadlocks across multiple rounds', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const serviceJwt = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'core-service',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:holds:confirm'],
    });

    for (let round = 0; round < 5; round += 1) {
      const targetSeat = seatId(round + 1);
      const holdRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${userTokens[round]!}`)
        .set('Idempotency-Key', `rel-vs-conf-round-${round}-key1`)
        .send({ showtimeId, seatIds: [targetSeat] });
      expect(holdRes.status).toBe(201);
      const holdId = holdRes.body.data.id as string;

      const bookingId = await createBookingFixture(db, {
        holdGroupId: holdId,
        userId: userIds[round]!,
        totalVnd: 90_000,
      });

      const [releaseRes, confirmRes] = await Promise.all([
        request(app)
          .delete(`/api/v1/seat-holds/${holdId}`)
          .set('Authorization', `Bearer ${userTokens[round]!}`),
        request(app)
          .post(`/api/v1/seat-holds/${holdId}/confirm`)
          .set('Authorization', `Bearer ${serviceJwt}`)
          .send({ bookingId }),
      ]);

      // Neither may ever return 500 or 40P01 deadlock
      expect(releaseRes.status).not.toBe(500);
      expect(confirmRes.status).not.toBe(500);

      const group = await db('core.seat_hold_groups').where('id', holdId).first();
      const allocs = await db('core.seat_allocations').where({
        showtime_id: showtimeId,
        seat_id: targetSeat,
        status: 'active',
      });

      if (confirmRes.status === 200) {
        expect(releaseRes.status).toBe(409);
        expect(releaseRes.body.error.code).toBe('HOLD_ALREADY_CONFIRMED');
        expect(group?.status).toBe('confirmed');
        expect(group?.released_at).toBeNull();
        expect(allocs).toHaveLength(1);
      } else {
        expect(releaseRes.status).toBe(204);
        expect(confirmRes.status).toBe(409);
        expect(confirmRes.body.error.code).toBe('HOLD_ALREADY_RELEASED');
        expect(group?.status).toBe('released');
        expect(group?.released_at).not.toBeNull();
        expect(allocs).toHaveLength(0);
      }
    }
  }, 60_000);

  it('CT-06: concurrent confirmation calls with the same bookingId are idempotent and produce exactly 1 allocation per seat', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeats = [seatId(6), seatId(7)];

    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${userTokens[0]!}`)
      .set('Idempotency-Key', 'ct06-confirm-idemp-0001')
      .send({ showtimeId, seatIds: targetSeats });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    const bookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: userIds[0]!,
      totalVnd: 180_000,
    });

    const serviceJwt = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'core-service',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:holds:confirm'],
    });

    const confirmResponses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/v1/seat-holds/${holdId}/confirm`)
          .set('Authorization', `Bearer ${serviceJwt}`)
          .send({ bookingId }),
      ),
    );

    for (const res of confirmResponses) {
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('confirmed');
      expect(res.body.data.bookingId).toBe(bookingId);
      expect(res.body.data.seatIds).toEqual(targetSeats);
    }

    // Also verify direct confirmSeatHoldForBookingInTx idempotency
    const txConfirm = await withTransaction(
      (trx) =>
        confirmSeatHoldForBookingInTx(trx, {
          holdGroupId: holdId,
          bookingId,
          isService: true,
        }),
      { db },
    );
    expect(txConfirm.status).toBe('confirmed');

    const activeAllocations = await db('core.seat_allocations').where({
      showtime_id: showtimeId,
      status: 'active',
    });
    expect(activeAllocations).toHaveLength(2);
    expect(activeAllocations.every((a) => a.booking_id === bookingId)).toBe(true);
  }, 60_000);

  it('expiry cleanup race: concurrent cleanupExpiredSeatHolds + new hold acquisition succeed without deadlocks', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(12);

    const initial = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${userTokens[0]!}`)
      .set('Idempotency-Key', 'expiry-race-init-0001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(initial.status).toBe(201);
    const oldHoldId = initial.body.data.id as string;

    await db.raw(
      `
      UPDATE core.seat_hold_groups
      SET created_at = NOW() - INTERVAL '305 seconds',
          expires_at = NOW() - INTERVAL '5 seconds'
      WHERE id = ?
      `,
      [oldHoldId],
    );
    await db.raw(
      `
      UPDATE core.seat_holds
      SET created_at = NOW() - INTERVAL '305 seconds',
          expires_at = NOW() - INTERVAL '5 seconds'
      WHERE hold_group_id = ?
      `,
      [oldHoldId],
    );

    const [cleanupA, cleanupB, ...newHoldAttempts] = await Promise.all([
      cleanupExpiredSeatHolds(db),
      cleanupExpiredSeatHolds(db),
      ...userTokens.slice(1, 11).map((token, idx) =>
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `expiry-race-new-${String(idx).padStart(4, '0')}`)
          .send({ showtimeId, seatIds: [targetSeat] }),
      ),
    ]);

    expect(cleanupA.expiredGroupCount + cleanupB.expiredGroupCount).toBeLessThanOrEqual(1);

    const winners = newHoldAttempts.filter((r) => r.status === 201);
    const losers = newHoldAttempts.filter((r) => r.status === 409);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(9);
  }, 60_000);
});
