import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createConnection, type AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signServiceJwt } from '@cinema/shared-utils';
import { AppError } from '../src/common/errors/AppError.js';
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

async function sendRawHttpPost(
  port: number,
  requestPath: string,
  headers: Array<[string, string]>,
  jsonBody: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const payload = JSON.stringify(jsonBody);
  const rawRequest = [
    `POST ${requestPath} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    'Connection: close',
    'Content-Type: application/json',
    ...headers.map(([name, value]) => `${name}: ${value}`),
    `Content-Length: ${Buffer.byteLength(payload, 'utf8')}`,
    '',
    payload,
  ].join('\r\n');

  const rawResponse = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(rawRequest);
    });
    socket.on('data', (chunk) => {
      chunks.push(chunk);
    });
    socket.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    socket.on('error', (err) => {
      reject(err);
    });
  });

  const separatorIdx = rawResponse.indexOf('\r\n\r\n');
  const head = separatorIdx >= 0 ? rawResponse.slice(0, separatorIdx) : rawResponse;
  let bodyText = separatorIdx >= 0 ? rawResponse.slice(separatorIdx + 4) : '';
  const statusLine = head.split('\r\n')[0] ?? '';
  const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
  const status = statusMatch ? Number(statusMatch[1]) : 0;

  if (/\r\ntransfer-encoding:\s*chunked/i.test(head)) {
    let decoded = '';
    let cursor = 0;
    while (cursor < bodyText.length) {
      const sizeEnd = bodyText.indexOf('\r\n', cursor);
      if (sizeEnd === -1) {
        break;
      }
      const chunkSize = Number.parseInt(bodyText.slice(cursor, sizeEnd), 16);
      if (!Number.isFinite(chunkSize) || chunkSize === 0) {
        break;
      }
      const chunkStart = sizeEnd + 2;
      decoded += bodyText.slice(chunkStart, chunkStart + chunkSize);
      cursor = chunkStart + chunkSize + 2;
    }
    bodyText = decoded;
  }

  return {
    status,
    body: bodyText.trim().length > 0 ? (JSON.parse(bodyText) as Record<string, unknown>) : {},
  };
}

async function createShowtimeFixture(
  db: Knex,
  options: {
    auditoriumId?: string;
    cinemaId?: string;
    state?: string;
    dayOffset?: number;
    prices?: Partial<Record<'standard' | 'vip' | 'couple', number>> | null;
  } = {},
): Promise<string> {
  const showtimeId = randomUUID();
  const dayOffset = options.dayOffset ?? 3;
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
    state: options.state ?? 'on_sale',
  });

  if (options.prices !== null) {
    const pricesToInsert: Array<{ showtime_id: string; seat_type: string; amount_vnd: number }> = [];
    const defaults = {
      standard: 90_000,
      vip: 120_000,
      couple: 130_000,
      ...options.prices,
    };
    for (const [seatType, amountVnd] of Object.entries(defaults)) {
      if (amountVnd !== undefined) {
        pricesToInsert.push({
          showtime_id: showtimeId,
          seat_type: seatType,
          amount_vnd: amountVnd,
        });
      }
    }
    if (pricesToInsert.length > 0) {
      await db('core.ticket_prices').insert(pricesToInsert);
    }
  }

  return showtimeId;
}

async function createBookingFixture(
  db: Knex,
  params: {
    holdGroupId: string;
    userId?: string;
    guestSessionToken?: string;
    status?: string;
    totalVnd?: number;
  },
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
    contact_name: 'Test Customer',
    contact_email: 'customer@cinema.test',
    hold_group_id: params.holdGroupId,
    idempotency_key: `bk-idem-${randomUUID()}`,
    status: params.status ?? 'pending_payment',
    total_vnd: params.totalVnd ?? 90_000,
    expires_at: new Date(Date.now() + 300_000).toISOString(),
  });

  return bookingId;
}

describe('SH-03 Atomic Seat Holding — PG17 Integration Tests', () => {
  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  let testDbUrl = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const app = buildSeatHoldsTestApp();

  const user1Id = '22222222-2222-4222-8222-222222222201';
  const user2Id = '22222222-2222-4222-8222-222222222202';
  let user1Token = '';
  let user2Token = '';
  const guest1Session = 'guest-session-sh03-alpha-01';
  const guest2Session = 'guest-session-sh03-beta-02';

  beforeAll(async () => {
    container = await startDisposablePg17();
    expect(container.port).not.toBe(5432);
    expect(container.containerName).not.toBe('cinema-postgres');

    testDbName = `sh03_holds_${Date.now()}`;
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

    await testDb('core.users').insert([
      {
        id: user1Id,
        email: 'sh03.user1@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'SH03 User One',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
      {
        id: user2Id,
        email: 'sh03.user2@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'SH03 User Two',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
    ]);

    await testDb('core.user_roles').insert([
      { user_id: user1Id, role_id: ROLE_IDS.customer, cinema_id: null },
      { user_id: user2Id, role_id: ROLE_IDS.customer, cinema_id: null },
    ]);

    user1Token = signUserJwt(user1Id);
    user2Token = signUserJwt(user2Id);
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
    await db('core.seats').update({ is_active: true });
  });

  it('SH-03 #1 & #23: holds 1 seat with exact 300-second server-clock expiry and integer VND total', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(1);

    const res = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-hold-single-seat-001')
      .send({
        showtimeId,
        seatIds: [targetSeat],
      });

    expect(res.status).toBe(201);
    expect(res.body.meta.requestId).toBeDefined();
    expect(res.body.data).toEqual({
      id: expect.any(String),
      showtimeId,
      seatIds: [targetSeat],
      status: 'active',
      expiresAt: expect.any(String),
      totalVnd: 90_000,
    });

    const group = await db('core.seat_hold_groups').where('id', res.body.data.id).first();
    const items = await db('core.seat_holds').where('hold_group_id', res.body.data.id);

    expect(group?.owner_ref).toBe(`user:${user1Id}`);
    expect(group?.status).toBe('active');
    expect(group?.released_at).toBeNull();
    expect(new Date(group.expires_at).getTime() - new Date(group.created_at).getTime()).toBe(
      env.SEAT_HOLD_TTL_SECONDS * 1000,
    );
    expect(items).toHaveLength(1);
    expect(
      new Date(items[0].expires_at).getTime() - new Date(items[0].created_at).getTime(),
    ).toBe(300_000);
  });

  it('SH-03 #2 & #7: holds exactly 8 physical seats (6 standard + 1 couple pair) and prices couple per physical seat', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db, {
      prices: { standard: 85_000, vip: 115_000, couple: 140_000 },
    });

    // 6 standard seats (1..6) + 1 couple pair (21, 22 = pair1_aud1) = 8 seats total
    const eightSeats = [
      seatId(1),
      seatId(2),
      seatId(3),
      seatId(4),
      seatId(5),
      seatId(6),
      seatId(21),
      seatId(22),
    ];

    const res = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-hold-eight-seats-001')
      .send({
        showtimeId,
        seatIds: eightSeats,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.seatIds).toHaveLength(8);
    expect(res.body.data.totalVnd).toBe(6 * 85_000 + 2 * 140_000);

    const rows = await db('core.seat_holds').where('hold_group_id', res.body.data.id);
    expect(rows).toHaveLength(8);
  });

  it('SH-03 #3, #4, #5 & CT-04: rejects 9 seats, 0 seats, duplicate seatIds (including mixed-case), and extra body fields with 422', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const nineSeats = Array.from({ length: 9 }, (_, i) => seatId(i + 1));
    const resNine = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-reject-nine-001')
      .send({ showtimeId, seatIds: nineSeats });
    expect(resNine.status).toBe(422);
    expect(resNine.body.error.code).toBe('VALIDATION_ERROR');

    const resEmpty = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-reject-empty-001')
      .send({ showtimeId, seatIds: [] });
    expect(resEmpty.status).toBe(422);
    expect(resEmpty.body.error.code).toBe('VALIDATION_ERROR');

    const resDup = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-reject-dup-001')
      .send({ showtimeId, seatIds: [seatId(1), seatId(1).toUpperCase()] });
    expect(resDup.status).toBe(422);
    expect(resDup.body.error.code).toBe('VALIDATION_ERROR');

    const resStrict = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-reject-strict-001')
      .send({ showtimeId, seatIds: [seatId(1)], userId: user2Id });
    expect(resStrict.status).toBe(422);
    expect(resStrict.body.error.code).toBe('VALIDATION_ERROR');

    const groupCount = await db('core.seat_hold_groups').count<{ count: string }[]>('id as count');
    expect(Number(groupCount[0]?.count)).toBe(0);
  });

  it('SH-03 #6: rejects seats from another auditorium, missing seats, and inactive seats atomically', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db, {
      auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
    });

    // Seat 25 belongs to hcm_q1_room2; mixed with valid seat 1 from room1 -> atomic rollback
    const wrongAudRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-wrong-aud-001')
      .send({ showtimeId, seatIds: [seatId(1), seatId(25)] });
    expect(wrongAudRes.status).toBe(422);
    expect(wrongAudRes.body.error.code).toBe('SEAT_WRONG_AUDITORIUM');

    // Non-existent seat mixed with valid seat 1
    const missingSeatRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-missing-seat-001')
      .send({ showtimeId, seatIds: [seatId(1), randomUUID()] });
    expect(missingSeatRes.status).toBe(422);
    expect(missingSeatRes.body.error.code).toBe('SEAT_NOT_FOUND');

    // Inactive seat
    await db('core.seats').where('id', seatId(2)).update({ is_active: false });
    const inactiveSeatRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-inactive-seat-001')
      .send({ showtimeId, seatIds: [seatId(1), seatId(2)] });
    expect(inactiveSeatRes.status).toBe(422);
    expect(inactiveSeatRes.body.error.code).toBe('SEAT_INACTIVE');

    const holdCount = await db('core.seat_holds').count<{ count: string }[]>('id as count');
    expect(Number(holdCount[0]?.count)).toBe(0);
  });

  it('SH-03 #8 & CT-03: rejects incomplete couple pair with 422 and creates no partial hold', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const pairSeats = await db('core.seats')
      .select<{ id: string }[]>('id')
      .where('couple_pair_id', SEAT_PAIR_IDS.pair1_aud1)
      .orderBy('seat_number', 'asc');
    expect(pairSeats).toHaveLength(2);

    const res = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-incomplete-pair-001')
      .send({
        showtimeId,
        seatIds: [seatId(1), pairSeats[0]!.id],
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INCOMPLETE_COUPLE_PAIR');

    const holdRows = await db('core.seat_holds').where('showtime_id', showtimeId);
    expect(holdRows).toHaveLength(0);
  });

  it('SH-03 #9, #10, #11 & CT-05: expires hold after 300s, rejects GET/confirm/DELETE with 410, and allows re-holding expired seat', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(3);

    const createRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-expiry-flow-001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(createRes.status).toBe(201);
    const holdId = createRes.body.data.id as string;

    const bookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      totalVnd: 90_000,
    });

    // Simulate 305 seconds elapsed on DB clock while preserving expires_at = created_at + 300s
    await db.raw(
      `
      UPDATE core.seat_hold_groups
      SET created_at = NOW() - INTERVAL '305 seconds',
          expires_at = NOW() - INTERVAL '5 seconds'
      WHERE id = ?
      `,
      [holdId],
    );
    await db.raw(
      `
      UPDATE core.seat_holds
      SET created_at = NOW() - INTERVAL '305 seconds',
          expires_at = NOW() - INTERVAL '5 seconds'
      WHERE hold_group_id = ?
      `,
      [holdId],
    );

    const getExpiredRes = await request(app)
      .get(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(getExpiredRes.status).toBe(410);
    expect(getExpiredRes.body.error.code).toBe('HOLD_EXPIRED');

    const confirmExpiredRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId });
    expect(confirmExpiredRes.status).toBe(410);
    expect(confirmExpiredRes.body.error.code).toBe('HOLD_EXPIRED');

    const deleteExpiredRes = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(deleteExpiredRes.status).toBe(410);
    expect(deleteExpiredRes.body.error.code).toBe('HOLD_EXPIRED');

    const allocCount = await db('core.seat_allocations').where('showtime_id', showtimeId);
    expect(allocCount).toHaveLength(0);

    // Without running background cleanup, another user immediately acquires the expired seat
    const reholdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-rehold-expired-002')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(reholdRes.status).toBe(201);
    expect(reholdRes.body.data.id).not.toBe(holdId);

    const oldGroup = await db('core.seat_hold_groups').where('id', holdId).first();
    const oldItems = await db('core.seat_holds').where('hold_group_id', holdId);
    expect(oldGroup?.status).toBe('expired');
    expect(oldGroup?.released_at).toBeNull();
    expect(oldItems[0]?.status).toBe('expired');
  });

  it('SH-03 #12 & #13: releases own hold idempotently (204), rejects non-owner access/release (403), and frees seat', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(4);

    const createRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-release-flow-001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(createRes.status).toBe(201);
    const holdId = createRes.body.data.id as string;

    // Different user cannot read or release, and guest headers are rejected (401)
    const otherUserGet = await request(app)
      .get(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(otherUserGet.status).toBe(403);
    expect(otherUserGet.body.error.code).toBe('FORBIDDEN');

    const guestDeleteRejected = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('X-Guest-Session', guest2Session);
    expect(guestDeleteRejected.status).toBe(401);

    const stillActive = await db('core.seat_hold_groups').where('id', holdId).first();
    expect(stillActive?.status).toBe('active');

    // Owner reads active hold
    const ownerGet = await request(app)
      .get(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(ownerGet.status).toBe(200);
    expect(ownerGet.body.data.status).toBe('active');

    // Owner releases hold
    const deleteRes1 = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(deleteRes1.status).toBe(204);

    const releasedGroup1 = await db('core.seat_hold_groups').where('id', holdId).first();
    expect(releasedGroup1?.status).toBe('released');
    expect(releasedGroup1?.released_at).not.toBeNull();

    // Repeated release is idempotent (204) and preserves original released_at
    const deleteRes2 = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(deleteRes2.status).toBe(204);

    const releasedGroup2 = await db('core.seat_hold_groups').where('id', holdId).first();
    expect(new Date(releasedGroup2.released_at).toISOString()).toBe(
      new Date(releasedGroup1.released_at).toISOString(),
    );

    // Released seat can be held immediately by another user
    const reholdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-rehold-released-002')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(reholdRes.status).toBe(201);
  });

  it('SH-03 #14 & #15: enforces DB-backed idempotency (no TTL extension, no resurrection, 409 conflict, owner isolation)', async () => {
    const db = getDb();
    const showtimeId1 = await createShowtimeFixture(db, { dayOffset: 3 });
    const showtimeId2 = await createShowtimeFixture(db, { dayOffset: 4 });
    const key = 'idem-shared-key-0001';

    const first = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId1, seatIds: [seatId(6), seatId(5)] });
    expect(first.status).toBe(201);

    // Same owner + same key + same logical payload (reordered & uppercased UUIDs) -> 200 & identical expiresAt
    const replay = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId1.toUpperCase(), seatIds: [seatId(5), seatId(6)] });
    expect(replay.status).toBe(200);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(replay.body.data.expiresAt).toBe(first.body.data.expiresAt);

    // Same owner + same key + different payload -> 409 IDEMPOTENCY_CONFLICT
    const conflictSeats = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId1, seatIds: [seatId(7)] });
    expect(conflictSeats.status).toBe(409);
    expect(conflictSeats.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    const conflictShowtime = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId2, seatIds: [seatId(5), seatId(6)] });
    expect(conflictShowtime.status).toBe(409);
    expect(conflictShowtime.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    // Different owner with same Idempotency-Key is completely isolated and succeeds
    const differentOwner = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId2, seatIds: [seatId(5)] });
    expect(differentOwner.status).toBe(201);
    expect(differentOwner.body.data.id).not.toBe(first.body.data.id);

    // Release first hold and retry with same key -> NEVER resurrected (409 HOLD_ALREADY_RELEASED)
    const releaseRes = await request(app)
      .delete(`/api/v1/seat-holds/${first.body.data.id}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(releaseRes.status).toBe(204);

    const retryReleased = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', key)
      .send({ showtimeId: showtimeId1, seatIds: [seatId(5), seatId(6)] });
    expect(retryReleased.status).toBe(409);
    expect(retryReleased.body.error.code).toBe('HOLD_ALREADY_RELEASED');

    // Create another hold and expire it -> retry NEVER resurrected (410 HOLD_EXPIRED)
    const expKey = 'idem-expired-retry-0002';
    const second = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', expKey)
      .send({ showtimeId: showtimeId1, seatIds: [seatId(8)] });
    expect(second.status).toBe(201);

    await db.raw(
      `
      UPDATE core.seat_hold_groups
      SET created_at = NOW() - INTERVAL '310 seconds',
          expires_at = NOW() - INTERVAL '10 seconds'
      WHERE id = ?
      `,
      [second.body.data.id],
    );
    await db.raw(
      `
      UPDATE core.seat_holds
      SET created_at = NOW() - INTERVAL '310 seconds',
          expires_at = NOW() - INTERVAL '10 seconds'
      WHERE hold_group_id = ?
      `,
      [second.body.data.id],
    );

    const retryExpired = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', expKey)
      .send({ showtimeId: showtimeId1, seatIds: [seatId(8)] });
    expect(retryExpired.status).toBe(410);
    expect(retryExpired.body.error.code).toBe('HOLD_EXPIRED');
  });

  it('SH-03 #19 & BO-01 boundary: confirms hold via service/owner without creating tickets, blocks subsequent holds on sold seats, and prevents release', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(9);

    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-confirm-flow-001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    const bookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      totalVnd: 90_000,
    });

    const serviceJwtValid = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'core-service',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:holds:confirm'],
    });
    const serviceJwtWrongScope = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'core-service',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:bookings:read'],
    });
    const serviceJwtWrongAud = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'cinema-services',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:holds:confirm'],
    });

    // Fail-closed auth checks on POST /confirm
    expect(
      (
        await request(app)
          .post(`/api/v1/seat-holds/${holdId}/confirm`)
          .set('Authorization', `Bearer ${serviceJwtWrongScope}`)
          .send({ bookingId })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/v1/seat-holds/${holdId}/confirm`)
          .set('Authorization', `Bearer ${serviceJwtWrongAud}`)
          .set('X-Guest-Session', guest1Session)
          .send({ bookingId })
      ).status,
    ).toBe(401);

    expect(
      (
        await request(app)
          .post(`/api/v1/seat-holds/${holdId}/confirm`)
          .set('Authorization', `Bearer ${user2Token}`)
          .send({ bookingId })
      ).status,
    ).toBe(403);

    // Valid service confirmation succeeds
    const confirmRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${serviceJwtValid}`)
      .send({ bookingId });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data).toEqual({
      id: holdId,
      showtimeId,
      bookingId,
      seatIds: [targetSeat],
      status: 'confirmed',
      expiresAt: holdRes.body.data.expiresAt,
      totalVnd: 90_000,
    });

    // CT-06 idempotent replay for same bookingId returns 200 with 1 allocation and 0 direct tickets
    const confirmReplay = await withTransaction((trx) =>
      confirmSeatHoldForBookingInTx(trx, {
        holdGroupId: holdId,
        bookingId,
        isService: true,
      }),
    );
    expect(confirmReplay.status).toBe('confirmed');

    const allocations = await db('core.seat_allocations').where({
      showtime_id: showtimeId,
      seat_id: targetSeat,
      status: 'active',
    });
    expect(allocations).toHaveLength(1);
    expect(allocations[0]?.booking_id).toBe(bookingId);

    const tickets = await db('core.tickets').select('*');
    expect(tickets).toHaveLength(0);

    // Confirmed hold cannot be released
    const releaseConfirmed = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(releaseConfirmed.status).toBe(409);
    expect(releaseConfirmed.body.error.code).toBe('HOLD_ALREADY_CONFIRMED');

    // Sold seat cannot be held by another user
    const holdSoldSeat = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-hold-sold-seat-002')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(holdSoldSeat.status).toBe(409);
    expect(holdSoldSeat.body.error.code).toBe('SEAT_UNAVAILABLE');

    // Confirming an already-confirmed hold with a different bookingId fails with 409
    const otherHold = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-confirm-other-hold-003')
      .send({ showtimeId, seatIds: [seatId(15)] });
    expect(otherHold.status).toBe(201);
    const otherBookingId = await createBookingFixture(db, {
      holdGroupId: otherHold.body.data.id,
      userId: user2Id,
      totalVnd: 90_000,
    });
    const mismatchConfirm = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${serviceJwtValid}`)
      .send({ bookingId: otherBookingId });
    expect(mismatchConfirm.status).toBe(409);
    expect(mismatchConfirm.body.error.code).toBe('HOLD_BOOKING_MISMATCH');
  });

  it('confirmSeatHold enforces booking existence/state, showtime confirmability, and owner confirmation', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-confirm-edges-001')
      .send({ showtimeId, seatIds: [seatId(16)] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    // Missing booking -> 404
    const missingBookingRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: randomUUID() });
    expect(missingBookingRes.status).toBe(404);
    expect(missingBookingRes.body.error.code).toBe('BOOKING_NOT_FOUND');

    // Cancelled booking -> 409 BOOKING_INVALID_STATE
    const cancelledBookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      status: 'cancelled',
      totalVnd: 90_000,
    });
    const cancelledBookingRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: cancelledBookingId });
    expect(cancelledBookingRes.status).toBe(409);
    expect(cancelledBookingRes.body.error.code).toBe('BOOKING_INVALID_STATE');

    // Pending booking, but showtime cancelled -> 409 SHOWTIME_NOT_CONFIRMABLE
    const validBookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      status: 'pending_payment',
      totalVnd: 90_000,
    });
    await db('core.showtimes').where('id', showtimeId).update({ state: 'cancelled' });
    const cancelledShowtimeRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: validBookingId });
    expect(cancelledShowtimeRes.status).toBe(409);
    expect(cancelledShowtimeRes.body.error.code).toBe('SHOWTIME_NOT_CONFIRMABLE');

    // Restore showtime to on_sale -> member owner confirms successfully (200)
    await db('core.showtimes').where('id', showtimeId).update({ state: 'on_sale' });
    const ownerConfirmRes = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: validBookingId });
    expect(ownerConfirmRes.status).toBe(200);
    expect(ownerConfirmRes.body.data.status).toBe('confirmed');
    expect(ownerConfirmRes.body.data.bookingId).toBe(validBookingId);
  });

  it('SH-03 #21 & #22: cleanupExpiredSeatHolds is idempotent and worker restart/omission never locks seats', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const h1 = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-cleanup-001')
      .send({ showtimeId, seatIds: [seatId(10)] });
    expect(h1.status).toBe(201);

    await db.raw(
      `
      UPDATE core.seat_hold_groups
      SET created_at = NOW() - INTERVAL '320 seconds',
          expires_at = NOW() - INTERVAL '20 seconds'
      WHERE id = ?
      `,
      [h1.body.data.id],
    );
    await db.raw(
      `
      UPDATE core.seat_holds
      SET created_at = NOW() - INTERVAL '320 seconds',
          expires_at = NOW() - INTERVAL '20 seconds'
      WHERE hold_group_id = ?
      `,
      [h1.body.data.id],
    );

    const firstCleanup = await cleanupExpiredSeatHolds(db);
    expect(firstCleanup).toEqual({ expiredGroupCount: 1, expiredHoldCount: 1 });

    const secondCleanup = await cleanupExpiredSeatHolds(db);
    expect(secondCleanup).toEqual({ expiredGroupCount: 0, expiredHoldCount: 0 });

    // Even if cleanup worker crashes and does not run for seat 11, transactional sweep reclaims it
    const h2 = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-cleanup-002')
      .send({ showtimeId, seatIds: [seatId(11)] });
    expect(h2.status).toBe(201);

    await db.raw(
      `
      UPDATE core.seat_hold_groups
      SET created_at = NOW() - INTERVAL '320 seconds',
          expires_at = NOW() - INTERVAL '20 seconds'
      WHERE id = ?
      `,
      [h2.body.data.id],
    );
    await db.raw(
      `
      UPDATE core.seat_holds
      SET created_at = NOW() - INTERVAL '320 seconds',
          expires_at = NOW() - INTERVAL '20 seconds'
      WHERE hold_group_id = ?
      `,
      [h2.body.data.id],
    );

    const h3 = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-cleanup-003')
      .send({ showtimeId, seatIds: [seatId(11)] });
    expect(h3.status).toBe(201);
  });

  it('rejects missing/invalid auth, bad Idempotency-Key, malformed UUIDs, non-on_sale showtime, and missing ticket prices', async () => {
    const db = getDb();
    const draftShowtimeId = await createShowtimeFixture(db, { state: 'draft', dayOffset: 3 });
    const onSaleNoPriceShowtimeId = await createShowtimeFixture(db, {
      state: 'on_sale',
      dayOffset: 4,
      prices: null,
    });

    // Missing auth
    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('Idempotency-Key', 'idem-no-auth-001')
          .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] })
      ).status,
    ).toBe(401);

    // Invalid Bearer + valid X-Guest-Session fails closed with 401
    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', 'Bearer invalid.jwt.token')
          .set('X-Guest-Session', guest1Session)
          .set('Idempotency-Key', 'idem-bad-bearer-001')
          .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] })
      ).status,
    ).toBe(401);

    // Missing / short / overlong Idempotency-Key
    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${user1Token}`)
          .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${user1Token}`)
          .set('Idempotency-Key', 'short')
          .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${user1Token}`)
          .set('Idempotency-Key', 'k'.repeat(129))
          .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] })
      ).status,
    ).toBe(422);

    // Malformed UUIDs
    expect(
      (
        await request(app)
          .get('/api/v1/seat-holds/not-a-uuid')
          .set('Authorization', `Bearer ${user1Token}`)
      ).status,
    ).toBe(422);

    // Non-existent showtime -> 404
    const missingShowtimeRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-missing-showtime-001')
      .send({ showtimeId: randomUUID(), seatIds: [seatId(1)] });
    expect(missingShowtimeRes.status).toBe(404);
    expect(missingShowtimeRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');

    // Draft showtime -> 409 SHOWTIME_NOT_ON_SALE
    const draftRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-draft-showtime-001')
      .send({ showtimeId: draftShowtimeId, seatIds: [seatId(1)] });
    expect(draftRes.status).toBe(409);
    expect(draftRes.body.error.code).toBe('SHOWTIME_NOT_ON_SALE');

    // Missing ticket price configuration -> 422 TICKET_PRICE_NOT_CONFIGURED
    const missingPriceRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-missing-price-001')
      .send({ showtimeId: onSaleNoPriceShowtimeId, seatIds: [seatId(1)] });
    expect(missingPriceRes.status).toBe(422);
    expect(missingPriceRes.body.error.code).toBe('TICKET_PRICE_NOT_CONFIGURED');
  });

  it('regression: rejects duplicate Idempotency-Key headers over raw HTTP (including folded 3-char keys) with 422 VALIDATION_ERROR', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const server = createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const address = server.address() as AddressInfo;
      const duplicateValidKeys = await sendRawHttpPost(
        address.port,
        '/api/v1/seat-holds',
        [
          ['Authorization', `Bearer ${user1Token}`],
          ['Idempotency-Key', 'idem-dup-one-0001'],
          ['Idempotency-Key', 'idem-dup-two-0002'],
        ],
        { showtimeId, seatIds: [seatId(1)] },
      );
      expect(duplicateValidKeys.status).toBe(422);
      expect((duplicateValidKeys.body.error as { code: string }).code).toBe('VALIDATION_ERROR');

      const duplicateShortKeys = await sendRawHttpPost(
        address.port,
        '/api/v1/seat-holds',
        [
          ['Authorization', `Bearer ${user1Token}`],
          ['Idempotency-Key', 'abc'],
          ['Idempotency-Key', 'def'],
        ],
        { showtimeId, seatIds: [seatId(2)] },
      );
      expect(duplicateShortKeys.status).toBe(422);
      expect((duplicateShortKeys.body.error as { code: string }).code).toBe('VALIDATION_ERROR');

      const duplicateMixedCaseHeader = await sendRawHttpPost(
        address.port,
        '/api/v1/seat-holds',
        [
          ['Authorization', `Bearer ${user1Token}`],
          ['Idempotency-Key', 'idem-case-alpha-001'],
          ['idempotency-key', 'idem-case-beta-002'],
        ],
        { showtimeId, seatIds: [seatId(3)] },
      );
      expect(duplicateMixedCaseHeader.status).toBe(422);
      expect((duplicateMixedCaseHeader.body.error as { code: string }).code).toBe(
        'VALIDATION_ERROR',
      );
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }

    const groups = await db('core.seat_hold_groups').count<{ count: string }[]>('id as count');
    expect(Number(groups[0]?.count)).toBe(0);
  });

  it('regression: CT-06 uppercase bookingId replay returns 200 with normalized bookingId and single allocation', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(17);

    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-ct06-uppercase-001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    const bookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      totalVnd: 90_000,
    });
    const uppercaseBookingId = bookingId.toUpperCase();

    const firstConfirm = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: uppercaseBookingId });
    expect(firstConfirm.status).toBe(200);
    expect(firstConfirm.body.data.status).toBe('confirmed');
    expect(firstConfirm.body.data.bookingId).toBe(bookingId);

    const replayHttp = await request(app)
      .post(`/api/v1/seat-holds/${holdId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: uppercaseBookingId });
    expect(replayHttp.status).toBe(200);
    expect(replayHttp.body.data.status).toBe('confirmed');
    expect(replayHttp.body.data.bookingId).toBe(bookingId);
    expect(replayHttp.body.data.seatIds).toEqual([targetSeat]);

    const replayTx = await withTransaction(
      (trx) =>
        confirmSeatHoldForBookingInTx(trx, {
          holdGroupId: holdId,
          bookingId: uppercaseBookingId,
          isService: true,
        }),
      { db },
    );
    expect(replayTx.status).toBe('confirmed');
    expect(replayTx.bookingId).toBe(bookingId);

    const allocations = await db('core.seat_allocations').where({
      showtime_id: showtimeId,
      seat_id: targetSeat,
      status: 'active',
    });
    expect(allocations).toHaveLength(1);
    expect(allocations[0]?.booking_id).toBe(bookingId);
  });

  it('regression: rejects hold confirmation with 409 HOLD_BOOKING_MISMATCH when booking owner differs from hold owner', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);

    const userHoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-owner-mismatch-user-001')
      .send({ showtimeId, seatIds: [seatId(18)] });
    expect(userHoldRes.status).toBe(201);
    const userHoldId = userHoldRes.body.data.id as string;

    const mismatchedUserBookingId = await createBookingFixture(db, {
      holdGroupId: userHoldId,
      userId: user2Id,
      totalVnd: 90_000,
    });

    const serviceJwt = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      sub: 'payment-service',
      aud: 'core-service',
      secret: env.SERVICE_JWT_SECRET,
      scope: ['core:holds:confirm'],
    });

    const ownerMismatchRes = await request(app)
      .post(`/api/v1/seat-holds/${userHoldId}/confirm`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ bookingId: mismatchedUserBookingId });
    expect(ownerMismatchRes.status).toBe(409);
    expect(ownerMismatchRes.body.error.code).toBe('HOLD_BOOKING_MISMATCH');

    const serviceMismatchRes = await request(app)
      .post(`/api/v1/seat-holds/${userHoldId}/confirm`)
      .set('Authorization', `Bearer ${serviceJwt}`)
      .send({ bookingId: mismatchedUserBookingId });
    expect(serviceMismatchRes.status).toBe(409);
    expect(serviceMismatchRes.body.error.code).toBe('HOLD_BOOKING_MISMATCH');

    const member2HoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user2Token}`)
      .set('Idempotency-Key', 'idem-owner-mismatch-member2-002')
      .send({ showtimeId, seatIds: [seatId(19)] });
    expect(member2HoldRes.status).toBe(201);
    const member2HoldId = member2HoldRes.body.data.id as string;

    const userBookingForMember2Hold = await createBookingFixture(db, {
      holdGroupId: member2HoldId,
      userId: user1Id,
      totalVnd: 90_000,
    });

    const member2MismatchRes = await request(app)
      .post(`/api/v1/seat-holds/${member2HoldId}/confirm`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ bookingId: userBookingForMember2Hold });
    expect(member2MismatchRes.status).toBe(409);
    expect(member2MismatchRes.body.error.code).toBe('HOLD_BOOKING_MISMATCH');

    const activeAllocs = await db('core.seat_allocations').where('showtime_id', showtimeId);
    expect(activeAllocs).toHaveLength(0);
    const holdRow = await db('core.seat_hold_groups').where('id', userHoldId).first();
    expect(holdRow?.status).toBe('active');
  });

  it('regression: sub-millisecond SQL expiry boundary confirms when expires_at > transaction_timestamp() and rejects when equal', async () => {
    const db = getDb();
    const showtimeId = await createShowtimeFixture(db);
    const targetSeat = seatId(20);

    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${user1Token}`)
      .set('Idempotency-Key', 'idem-subms-boundary-001')
      .send({ showtimeId, seatIds: [targetSeat] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    const bookingId = await createBookingFixture(db, {
      holdGroupId: holdId,
      userId: user1Id,
      totalVnd: 90_000,
    });

    // Ensure exact boundary equality (expires_at === transaction_timestamp()) rejects with 410
    let caughtExactBoundary: unknown;
    try {
      await withTransaction(
        async (trx) => {
          await trx.raw(
            `
            UPDATE core.seat_hold_groups
            SET expires_at = transaction_timestamp()
            WHERE id = ?
            `,
            [holdId],
          );
          await trx.raw(
            `
            UPDATE core.seat_holds
            SET expires_at = transaction_timestamp()
            WHERE hold_group_id = ?
            `,
            [holdId],
          );
          await confirmSeatHoldForBookingInTx(trx, {
            holdGroupId: holdId,
            bookingId,
            ownerRef: `user:${user1Id}`,
          });
        },
        { db },
      );
    } catch (err) {
      caughtExactBoundary = err;
    }
    expect(caughtExactBoundary).toBeInstanceOf(AppError);
    expect((caughtExactBoundary as AppError).statusCode).toBe(410);
    expect((caughtExactBoundary as AppError).code).toBe('HOLD_EXPIRED');

    // Now test sub-millisecond future expiry within the same millisecond as transaction_timestamp()
    let subMsConfirmed = false;
    for (let attempt = 0; attempt < 30 && !subMsConfirmed; attempt += 1) {
      subMsConfirmed = await withTransaction(
        async (trx) => {
          const clockRes = await trx.raw<{ rows: Array<{ sub_ms: number }> }>(
            `SELECT (EXTRACT(microseconds FROM transaction_timestamp())::bigint % 1000)::int AS sub_ms`,
          );
          const subMs = clockRes.rows[0]?.sub_ms ?? 999;
          if (subMs >= 900) {
            return false;
          }

          await trx.raw(
            `
            UPDATE core.seat_hold_groups
            SET expires_at = date_trunc('milliseconds', transaction_timestamp()) + INTERVAL '900 microseconds'
            WHERE id = ?
            `,
            [holdId],
          );
          await trx.raw(
            `
            UPDATE core.seat_holds
            SET expires_at = date_trunc('milliseconds', transaction_timestamp()) + INTERVAL '900 microseconds'
            WHERE hold_group_id = ?
            `,
            [holdId],
          );

          const checkRes = await trx.raw<{
            rows: Array<{ is_sql_expired: boolean; same_ms: boolean }>;
          }>(
            `
            SELECT
              (expires_at <= transaction_timestamp()) AS is_sql_expired,
              date_trunc('milliseconds', expires_at) = date_trunc('milliseconds', transaction_timestamp()) AS same_ms
            FROM core.seat_hold_groups
            WHERE id = ?
            `,
            [holdId],
          );
          expect(checkRes.rows[0]?.is_sql_expired).toBe(false);
          expect(checkRes.rows[0]?.same_ms).toBe(true);

          const confirmed = await confirmSeatHoldForBookingInTx(trx, {
            holdGroupId: holdId,
            bookingId,
            ownerRef: `user:${user1Id}`,
          });
          expect(confirmed.status).toBe('confirmed');
          expect(confirmed.bookingId).toBe(bookingId);
          return true;
        },
        { db },
      );
    }

    expect(subMsConfirmed).toBe(true);
  });
});
