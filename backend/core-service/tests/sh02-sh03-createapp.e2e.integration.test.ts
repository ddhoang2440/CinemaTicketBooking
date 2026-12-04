import { createHash, createHmac, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signServiceJwt } from '@cinema/shared-utils';
import { createApp } from '../src/app.js';
import { closeDb, getDb } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { ROLE_IDS } from '../db/seeds/00_roles.js';
import { AUDITORIUM_IDS, CINEMA_IDS, MOVIE_IDS } from '../db/seeds/01_catalog.js';
import {
  initCinemaSchemasAndExtensions,
  startDisposablePg17,
  type DisposablePg17Container,
} from './helpers/pg17-container.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../db/migrations');
const seedsDir = path.resolve(__dirname, '../db/seeds');

function seatId(seq: number): string {
  return `50000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signUserJwt(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sig = createHmac('sha256', env.JWT_SECRET).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

async function createBookingFixture(
  db: Knex,
  params: {
    holdGroupId: string;
    userId?: string;
    guestSessionToken?: string;
    totalVnd: number;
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
    contact_name: 'E2E Customer',
    contact_email: 'e2e.customer@cinema.test',
    hold_group_id: params.holdGroupId,
    idempotency_key: `e2e-bk-${randomUUID()}`,
    status: 'pending_payment',
    total_vnd: params.totalVnd,
    expires_at: new Date(Date.now() + 300_000).toISOString(),
  });

  return bookingId;
}

describe('SH-02 & SH-03 End-to-End createApp() Verification (PG17)', () => {
  const app = createApp();

  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  let testDbUrl = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const staffQ1UserId = '33333333-3333-4333-8333-333333333301';
  const managerQ1UserId = '33333333-3333-4333-8333-333333333302';
  const customer1UserId = '33333333-3333-4333-8333-333333333303';
  const customer2UserId = '33333333-3333-4333-8333-333333333304';

  let staffQ1Token = '';
  let managerQ1Token = '';
  let customer1Token = '';
  let customer2Token = '';
  const guestSession = 'guest-session-createapp-e2e-0001';

  beforeAll(async () => {
    container = await startDisposablePg17();
    expect(container.port).not.toBe(5432);
    expect(container.containerName).not.toBe('cinema-postgres');

    testDbName = `sh02_sh03_createapp_e2e_${Date.now()}`;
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

    const db = getDb();
    await db('core.users').insert([
      {
        id: staffQ1UserId,
        email: 'staff.q1.e2e@cinema.test',
        password_hash: 'hashed',
        full_name: 'E2E Staff Q1',
        status: 'active',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: managerQ1UserId,
        email: 'manager.q1.e2e@cinema.test',
        password_hash: 'hashed',
        full_name: 'E2E Manager Q1',
        status: 'active',
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: customer1UserId,
        email: 'customer1.e2e@cinema.test',
        password_hash: 'hashed',
        full_name: 'E2E Customer 1',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
      {
        id: customer2UserId,
        email: 'customer2.e2e@cinema.test',
        password_hash: 'hashed',
        full_name: 'E2E Customer 2',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
    ]);

    await db('core.user_roles').insert([
      { user_id: staffQ1UserId, role_id: ROLE_IDS.staff, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: managerQ1UserId, role_id: ROLE_IDS.manager, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: customer1UserId, role_id: ROLE_IDS.customer, cinema_id: null },
      { user_id: customer2UserId, role_id: ROLE_IDS.customer, cinema_id: null },
    ]);

    staffQ1Token = signUserJwt(staffQ1UserId);
    managerQ1Token = signUserJwt(managerQ1UserId);
    customer1Token = signUserJwt(customer1UserId);
    customer2Token = signUserJwt(customer2UserId);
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

  it('verifies Express createApp() security headers, CORS, requestId, 404 notFoundHandler, and errorHandler envelope', async () => {
    const customRequestId = 'e2e-req-middleware-001';
    const healthRes = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', env.WEB_ORIGIN)
      .set('x-request-id', customRequestId);

    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-powered-by']).toBeUndefined();
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['access-control-allow-origin']).toBe(env.WEB_ORIGIN);
    expect(healthRes.headers['x-request-id']).toBe(customRequestId);
    expect(healthRes.body.meta.requestId).toBe(customRequestId);

    const notFoundRes = await request(app).get('/api/v1/unknown-sh02-sh03-route');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers['x-request-id']).toBeDefined();
    expect(notFoundRes.body).toEqual({
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: 'Route GET /api/v1/unknown-sh02-sh03-route was not found on core-service.',
      },
      meta: {
        requestId: notFoundRes.headers['x-request-id'],
      },
    });

    const invalidUuidRes = await request(app).get('/api/v1/showtimes/not-a-uuid');
    expect(invalidUuidRes.status).toBe(422);
    expect(invalidUuidRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidUuidRes.body.meta.requestId).toBeDefined();
  });

  it('exercises all SH-02 & SH-03 endpoints end-to-end through createApp()', async () => {
    const db = getDb();
    const standardSeat1 = seatId(1);
    const vipSeat13 = seatId(13);
    const coupleSeat21 = seatId(21);
    const coupleSeat22 = seatId(22);

    // 1. POST /api/v1/showtimes (draft, auto-computed endsAt = startsAt + 131m)
    const createRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: CINEMA_IDS.hcm_q1,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T12:30:00Z',
        format: 'IMAX',
        state: 'draft',
      });
    expect(createRes.status).toBe(201);
    const showtimeId = createRes.body.data.id as string;
    expect(createRes.body.data).toMatchObject({
      id: showtimeId,
      movieId: MOVIE_IDS.mai,
      cinemaId: CINEMA_IDS.hcm_q1,
      auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
      startsAt: '2026-12-20T12:30:00.000Z',
      endsAt: '2026-12-20T14:41:00.000Z',
      format: 'IMAX',
      state: 'draft',
    });

    // 2. GET /api/v1/showtimes (Asia/Ho_Chi_Minh date filter + pagination meta)
    const listRes = await request(app)
      .get('/api/v1/showtimes')
      .query({
        cinemaId: CINEMA_IDS.hcm_q1,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        date: '2026-12-20',
        format: 'IMAX',
        state: 'draft',
        page: 1,
        pageSize: 10,
      });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(showtimeId);
    expect(listRes.body.meta).toMatchObject({
      page: 1,
      pageSize: 10,
      total: 1,
      totalPages: 1,
      requestId: expect.any(String),
    });

    // 3. GET /api/v1/showtimes/:showtimeId
    const getOneRes = await request(app).get(`/api/v1/showtimes/${showtimeId}`);
    expect(getOneRes.status).toBe(200);
    expect(getOneRes.body.data.id).toBe(showtimeId);

    // 4. PATCH /api/v1/showtimes/:showtimeId
    const patchRes = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}`)
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({ format: '2D' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.format).toBe('2D');

    // 5. PUT /api/v1/showtimes/:showtimeId/prices (staff forbidden 403, manager succeeds 200)
    const staffPriceRes = await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({
        prices: [{ seatType: 'standard', amountVnd: 90_000 }],
      });
    expect(staffPriceRes.status).toBe(403);
    expect(staffPriceRes.body.error.code).toBe('FORBIDDEN');

    const putPricesRes = await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        prices: [
          { seatType: 'standard', amountVnd: 90_000 },
          { seatType: 'vip', amountVnd: 120_000 },
          { seatType: 'couple', amountVnd: 130_000 },
        ],
      });
    expect(putPricesRes.status).toBe(200);
    expect(putPricesRes.body.data).toHaveLength(3);

    // 6. GET /api/v1/showtimes/:showtimeId/prices
    const getPricesRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/prices`);
    expect(getPricesRes.status).toBe(200);
    expect(getPricesRes.body.data.map((p: { seatType: string }) => p.seatType)).toEqual([
      'couple',
      'standard',
      'vip',
    ]);

    // 7. PATCH /api/v1/showtimes/:showtimeId/state (draft -> on_sale)
    const stateRes = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}/state`)
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({ state: 'on_sale' });
    expect(stateRes.status).toBe(200);
    expect(stateRes.body.data.state).toBe('on_sale');

    // 8. POST /api/v1/showtimes/:showtimeId/quote (server-authoritative integer VND)
    const quoteRes = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/quote`)
      .send({ seatIds: [standardSeat1, coupleSeat21, coupleSeat22] });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data).toEqual({
      showtimeId,
      currency: 'VND',
      totalVnd: 350_000,
      items: [
        { seatId: standardSeat1, seatType: 'standard', unitPriceVnd: 90_000 },
        { seatId: coupleSeat21, seatType: 'couple', unitPriceVnd: 130_000 },
        { seatId: coupleSeat22, seatType: 'couple', unitPriceVnd: 130_000 },
      ],
    });

    // 9. GET /api/v1/showtimes/:showtimeId/seats (initially available)
    const seatsBeforeHoldRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(seatsBeforeHoldRes.status).toBe(200);
    expect(seatsBeforeHoldRes.body.data).toHaveLength(24);
    const seat1Before = seatsBeforeHoldRes.body.data.find(
      (s: { id: string }) => s.id === standardSeat1,
    );
    expect(seat1Before).toMatchObject({ status: 'available', priceVnd: 90_000 });

    // 10. POST /api/v1/seat-holds (user1 creates hold + idempotent 200 replay)
    const holdKey1 = 'createapp-e2e-hold-key-001';
    const createHoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customer1Token}`)
      .set('Idempotency-Key', holdKey1)
      .send({
        showtimeId,
        seatIds: [standardSeat1, vipSeat13],
      });
    expect(createHoldRes.status).toBe(201);
    const holdId1 = createHoldRes.body.data.id as string;
    expect(createHoldRes.body.data).toMatchObject({
      id: holdId1,
      showtimeId,
      status: 'active',
      totalVnd: 210_000,
    });

    const replayHoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customer1Token}`)
      .set('Idempotency-Key', holdKey1)
      .send({
        showtimeId,
        seatIds: [vipSeat13, standardSeat1],
      });
    expect(replayHoldRes.status).toBe(200);
    expect(replayHoldRes.body.data.id).toBe(holdId1);
    expect(replayHoldRes.body.data.expiresAt).toBe(createHoldRes.body.data.expiresAt);

    // Seats map reflects held seats
    const seatsDuringHoldRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(seatsDuringHoldRes.status).toBe(200);
    expect(
      seatsDuringHoldRes.body.data.find((s: { id: string }) => s.id === standardSeat1)?.status,
    ).toBe('held');

    // 11. GET /api/v1/seat-holds/:holdId (owner 200, non-owner 403)
    const getHoldRes = await request(app)
      .get(`/api/v1/seat-holds/${holdId1}`)
      .set('Authorization', `Bearer ${customer1Token}`);
    expect(getHoldRes.status).toBe(200);
    expect(getHoldRes.body.data.status).toBe('active');

    const getHoldForbidden = await request(app)
      .get(`/api/v1/seat-holds/${holdId1}`)
      .set('Authorization', `Bearer ${customer2Token}`);
    expect(getHoldForbidden.status).toBe(403);
    expect(getHoldForbidden.body.error.code).toBe('FORBIDDEN');

    // 12. POST /api/v1/showtimes/:showtimeId/cancel blocked while active hold exists (409)
    const cancelBlockedRes = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/cancel`)
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({ reason: 'Maintenance check' });
    expect(cancelBlockedRes.status).toBe(409);
    expect(cancelBlockedRes.body.error.code).toBe('SHOWTIME_HAS_ACTIVE_RESERVATIONS');

    // 13. DELETE /api/v1/seat-holds/:holdId (204 + seat returns to available)
    const deleteHoldRes = await request(app)
      .delete(`/api/v1/seat-holds/${holdId1}`)
      .set('Authorization', `Bearer ${customer1Token}`);
    expect(deleteHoldRes.status).toBe(204);

    const seatsAfterReleaseRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(
      seatsAfterReleaseRes.body.data.find((s: { id: string }) => s.id === standardSeat1)?.status,
    ).toBe('available');

    // 14. Guest session is rejected (member-only policy), while authenticated hold + fail-closed service JWT + member confirm work
    const rejectedGuestHoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('X-Guest-Session', guestSession)
      .set('Idempotency-Key', 'createapp-e2e-guest-rejected-001')
      .send({
        showtimeId,
        seatIds: [coupleSeat21, coupleSeat22],
      });
    expect(rejectedGuestHoldRes.status).toBe(401);

    const memberHoldRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customer1Token}`)
      .set('Idempotency-Key', 'createapp-e2e-member-key-002')
      .send({
        showtimeId,
        seatIds: [coupleSeat21, coupleSeat22],
      });
    expect(memberHoldRes.status).toBe(201);
    const memberHoldId = memberHoldRes.body.data.id as string;

    const memberBookingId = await createBookingFixture(db, {
      holdGroupId: memberHoldId,
      userId: customer1UserId,
      totalVnd: 260_000,
    });

    const wrongScopeServiceToken = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      aud: env.SERVICE_JWT_AUDIENCE,
      sub: 'payment-service',
      scope: ['core:bookings:read'],
      secret: env.SERVICE_JWT_SECRET,
      expiresInSeconds: 120,
    });

    const failClosedConfirm = await request(app)
      .post(`/api/v1/seat-holds/${memberHoldId}/confirm`)
      .set('Authorization', `Bearer ${wrongScopeServiceToken}`)
      .set('X-Guest-Session', guestSession)
      .send({ bookingId: memberBookingId });
    expect(failClosedConfirm.status).toBe(403);
    expect(failClosedConfirm.body.error.code).toBe('FORBIDDEN');

    const memberConfirmRes = await request(app)
      .post(`/api/v1/seat-holds/${memberHoldId}/confirm`)
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ bookingId: memberBookingId });
    expect(memberConfirmRes.status).toBe(200);
    expect(memberConfirmRes.body.data).toMatchObject({
      id: memberHoldId,
      bookingId: memberBookingId,
      status: 'confirmed',
      totalVnd: 260_000,
    });

    // 15. User hold + Service JWT confirm (core:holds:confirm) + idempotent replay (CT-06)
    const userHoldRes2 = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customer2Token}`)
      .set('Idempotency-Key', 'createapp-e2e-user-key-003')
      .send({
        showtimeId,
        seatIds: [standardSeat1],
      });
    expect(userHoldRes2.status).toBe(201);
    const userHoldId2 = userHoldRes2.body.data.id as string;

    const userBookingId2 = await createBookingFixture(db, {
      holdGroupId: userHoldId2,
      userId: customer2UserId,
      totalVnd: 90_000,
    });

    const serviceConfirmToken = signServiceJwt({
      issuer: env.SERVICE_JWT_ISSUER,
      aud: env.SERVICE_JWT_AUDIENCE,
      sub: 'payment-service',
      scope: ['core:holds:confirm'],
      secret: env.SERVICE_JWT_SECRET,
      expiresInSeconds: 120,
    });

    const serviceConfirm1 = await request(app)
      .post(`/api/v1/seat-holds/${userHoldId2}/confirm`)
      .set('Authorization', `Bearer ${serviceConfirmToken}`)
      .send({ bookingId: userBookingId2 });
    expect(serviceConfirm1.status).toBe(200);
    expect(serviceConfirm1.body.data.status).toBe('confirmed');
    expect(serviceConfirm1.body.data.bookingId).toBe(userBookingId2);

    const serviceConfirm2 = await request(app)
      .post(`/api/v1/seat-holds/${userHoldId2}/confirm`)
      .set('Authorization', `Bearer ${serviceConfirmToken}`)
      .send({ bookingId: userBookingId2 });
    expect(serviceConfirm2.status).toBe(200);
    expect(serviceConfirm2.body.data.status).toBe('confirmed');

    // Verify BO-01 boundary: seat_allocations created, zero tickets inserted
    const allocations = await db('core.seat_allocations')
      .whereIn('booking_id', [memberBookingId, userBookingId2])
      .andWhere('status', 'active');
    expect(allocations).toHaveLength(3);

    const ticketsCount = await db('core.tickets').count<{ count: string }>('* as count').first();
    expect(Number(ticketsCount?.count ?? 0)).toBe(0);

    // Seats reflect sold state via GET /api/v1/showtimes/:showtimeId/seats
    const seatsSoldRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(seatsSoldRes.status).toBe(200);
    expect(
      seatsSoldRes.body.data.find((s: { id: string }) => s.id === standardSeat1)?.status,
    ).toBe('sold');
    expect(
      seatsSoldRes.body.data.find((s: { id: string }) => s.id === coupleSeat21)?.status,
    ).toBe('sold');

    // 16. POST /api/v1/showtimes/:showtimeId/cancel succeeds on showtime with no active reservations
    const secondShowtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T16:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(secondShowtimeRes.status).toBe(201);
    const secondShowtimeId = secondShowtimeRes.body.data.id as string;

    const cancelSuccessRes = await request(app)
      .post(`/api/v1/showtimes/${secondShowtimeId}/cancel`)
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({ reason: 'Projector maintenance' });
    expect(cancelSuccessRes.status).toBe(200);
    expect(cancelSuccessRes.body.data.state).toBe('cancelled');
  });

  it('handles body-parser errors (413/400) with requestId, non-string cinemaId (422), and case-insensitive UUID normalization', async () => {
    const db = getDb();

    // 1. Oversized JSON (>100kb) -> 413 PAYLOAD_TOO_LARGE with requestId
    const oversizedRes = await request(app)
      .post('/api/v1/showtimes')
      .set('x-request-id', 'e2e-oversized-json-001')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ padding: 'x'.repeat(120 * 1024) }));
    expect(oversizedRes.status).toBe(413);
    expect(oversizedRes.headers['x-request-id']).toBe('e2e-oversized-json-001');
    expect(oversizedRes.body).toEqual({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds size limit.',
      },
      meta: {
        requestId: 'e2e-oversized-json-001',
      },
    });

    // 2. Malformed JSON -> 400 INVALID_JSON with requestId
    const malformedRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('x-request-id', 'e2e-malformed-json-001')
      .set('Content-Type', 'application/json')
      .send('{"showtimeId": "broken"');
    expect(malformedRes.status).toBe(400);
    expect(malformedRes.headers['x-request-id']).toBe('e2e-malformed-json-001');
    expect(malformedRes.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
      },
      meta: {
        requestId: 'e2e-malformed-json-001',
      },
    });

    // 3. POST /api/v1/showtimes with non-string cinemaId: 123 -> 422 VALIDATION_ERROR (staff) / 403 (customer)
    const custNonStringCinemaRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: 123,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-21T08:00:00Z',
        format: '2D',
      });
    expect(custNonStringCinemaRes.status).toBe(403);
    expect(custNonStringCinemaRes.body.error.code).toBe('FORBIDDEN');

    const nonStringCinemaRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: 123,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-21T08:00:00Z',
        format: '2D',
      });
    expect(nonStringCinemaRes.status).toBe(422);
    expect(nonStringCinemaRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(nonStringCinemaRes.body.meta.requestId).toBeDefined();

    // 4. Case-insensitive UUID normalization for cinemaId scope (auth.ts & showtimes.service.ts) and pricing quote
    const hexCinemaId = '20000000-0000-4000-8000-abcdef000001';
    const hexAuditoriumId = '30000000-0000-4000-8000-abcdef000001';
    const hexSeatId = '50000000-0000-4000-8000-abcdef123456';

    await db('core.cinemas').insert({
      id: hexCinemaId,
      name: 'E2E Hex Cinema',
      city: 'TP.HCM',
      address: '123 Hex Street',
      status: 'active',
    });
    await db('core.auditoriums').insert({
      id: hexAuditoriumId,
      cinema_id: hexCinemaId,
      name: 'Hex Hall 1',
      total_seats: 1,
      supported_formats: ['2D'],
      status: 'active',
    });
    await db('core.seats').insert({
      id: hexSeatId,
      auditorium_id: hexAuditoriumId,
      row_label: 'Z',
      seat_number: 99,
      seat_type: 'standard',
      couple_pair_id: null,
      is_active: true,
    });
    await db('core.user_roles').insert({
      user_id: managerQ1UserId,
      role_id: ROLE_IDS.manager,
      cinema_id: hexCinemaId,
    });

    const upperCinemaShowtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: hexCinemaId.toUpperCase(),
        auditoriumId: hexAuditoriumId.toUpperCase(),
        startsAt: '2026-12-21T10:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(upperCinemaShowtimeRes.status).toBe(201);
    const hexShowtimeId = upperCinemaShowtimeRes.body.data.id as string;

    const hexPriceRes = await request(app)
      .put(`/api/v1/showtimes/${hexShowtimeId.toUpperCase()}/prices`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        prices: [{ seatType: 'standard', amountVnd: 95_000 }],
      });
    expect(hexPriceRes.status).toBe(200);

    const mixedCaseDupQuoteRes = await request(app)
      .post(`/api/v1/showtimes/${hexShowtimeId}/quote`)
      .send({
        seatIds: [hexSeatId.toLowerCase(), hexSeatId.toUpperCase()],
      });
    expect(mixedCaseDupQuoteRes.status).toBe(422);
    expect(mixedCaseDupQuoteRes.body.error.code).toBe('VALIDATION_ERROR');

    const upperCaseQuoteRes = await request(app)
      .post(`/api/v1/showtimes/${hexShowtimeId.toUpperCase()}/quote`)
      .send({
        seatIds: [hexSeatId.toUpperCase()],
      });
    expect(upperCaseQuoteRes.status).toBe(200);
    expect(upperCaseQuoteRes.body.data).toEqual({
      showtimeId: hexShowtimeId,
      currency: 'VND',
      totalVnd: 95_000,
      items: [
        {
          seatId: hexSeatId,
          seatType: 'standard',
          unitPriceVnd: 95_000,
        },
      ],
    });
  });
});
