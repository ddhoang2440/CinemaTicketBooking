import { createHmac, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorHandler } from '../src/common/middleware/errorHandler.js';
import { notFoundHandler } from '../src/common/middleware/notFound.js';
import { requestIdMiddleware } from '../src/common/middleware/requestId.js';
import { closeDb, getDb } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { calculateSeatQuote, pricingRouter } from '../src/modules/pricing/index.js';
import { seatsRouter } from '../src/modules/seats/index.js';
import { showtimesRouter } from '../src/modules/showtimes/index.js';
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

function createSh02TestApp() {
  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  app.use('/api/v1/showtimes', showtimesRouter, pricingRouter, seatsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('SH-02 — Showtimes, Ticket Pricing, Quotes & Seat Availability (PG17 Integration)', () => {
  const app = createSh02TestApp();

  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  let testDbUrl = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const customerUserId = '22222222-2222-4222-8222-222222222201';
  const staffQ1UserId = '22222222-2222-4222-8222-222222222202';
  const managerQ1UserId = '22222222-2222-4222-8222-222222222203';
  const managerQ7UserId = '22222222-2222-4222-8222-222222222204';
  const adminUserId = '22222222-2222-4222-8222-222222222205';
  const dualStaffQ1ManagerQ7UserId = '22222222-2222-4222-8222-222222222206';

  let customerToken = '';
  let staffQ1Token = '';
  let managerQ1Token = '';
  let managerQ7Token = '';
  let adminToken = '';
  let dualRoleToken = '';

  const inactiveMovieId = '10000000-0000-4000-8000-000000000099';

  beforeAll(async () => {
    container = await startDisposablePg17();
    testDbName = `sh02_api_${Date.now()}`;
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

    await db('core.movies').insert({
      id: inactiveMovieId,
      title: 'Archived Film',
      duration_min: 100,
      status: 'inactive',
    });

    await db('core.users').insert([
      {
        id: customerUserId,
        email: 'customer.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Customer SH02',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
      {
        id: staffQ1UserId,
        email: 'staff.q1.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Staff Q1',
        status: 'active',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: managerQ1UserId,
        email: 'manager.q1.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Manager Q1',
        status: 'active',
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: managerQ7UserId,
        email: 'manager.q7.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Manager Q7',
        status: 'active',
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
      {
        id: adminUserId,
        email: 'admin.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Admin SH02',
        status: 'active',
        role_id: ROLE_IDS.admin,
      },
      {
        id: dualStaffQ1ManagerQ7UserId,
        email: 'dual.sh02@cinema.test',
        password_hash: 'hashed',
        full_name: 'Dual Staff Q1 Manager Q7',
        status: 'active',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
    ]);

    await db('core.user_roles').insert([
      { user_id: customerUserId, role_id: ROLE_IDS.customer, cinema_id: null },
      { user_id: staffQ1UserId, role_id: ROLE_IDS.staff, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: managerQ1UserId, role_id: ROLE_IDS.manager, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: managerQ7UserId, role_id: ROLE_IDS.manager, cinema_id: CINEMA_IDS.hcm_q7 },
      { user_id: adminUserId, role_id: ROLE_IDS.admin, cinema_id: null },
      {
        user_id: dualStaffQ1ManagerQ7UserId,
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
    ]);

    customerToken = signUserJwt(customerUserId);
    staffQ1Token = signUserJwt(staffQ1UserId);
    managerQ1Token = signUserJwt(managerQ1UserId);
    managerQ7Token = signUserJwt(managerQ7UserId);
    adminToken = signUserJwt(adminUserId);
    dualRoleToken = signUserJwt(dualStaffQ1ManagerQ7UserId);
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

  it('1 & 2. Creates showtimes, validates RBAC/cinema scope, and rejects invalid movie/cinema/auditorium/format/time', async () => {
    // Unauthenticated -> 401
    const unauth = await request(app).post('/api/v1/showtimes').send({
      movieId: MOVIE_IDS.mai,
      auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
      startsAt: '2026-12-20T02:00:00Z',
      format: '2D',
    });
    expect(unauth.status).toBe(401);

    // Customer -> 403
    const cust = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(cust.status).toBe(403);

    // Out-of-scope manager (Q7 creating in Q1) -> 403
    const wrongCinemaMgr = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ7Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(wrongCinemaMgr.status).toBe(403);

    // Malformed UUID -> 422
    const badUuid = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: 'not-a-uuid',
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(badUuid.status).toBe(422);

    // Missing auditorium -> 404
    const missingAud = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: randomUUID(),
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(missingAud.status).toBe(404);

    // Mismatched cinemaId -> 422
    const mismatchCinema = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: CINEMA_IDS.hcm_q7,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(mismatchCinema.status).toBe(422);

    // Missing movie -> 404
    const missingMovie = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: randomUUID(),
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(missingMovie.status).toBe(404);

    // Inactive movie -> 422
    const inactiveMovie = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: inactiveMovieId,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: '2D',
      });
    expect(inactiveMovie.status).toBe(422);

    // Unsupported format (IMAX on room2 which supports only 2D) -> 422
    const unsupportedFormat = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-20T02:00:00Z',
        format: 'IMAX',
      });
    expect(unsupportedFormat.status).toBe(422);

    // endsAt shorter than movie duration (131m) -> 422
    const shortEndsAt = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        endsAt: '2026-12-20T03:00:00Z',
        format: '2D',
      });
    expect(shortEndsAt.status).toBe(422);

    // Valid creation by scoped staff in Q1 (movie mai = 131m)
    const createdRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T02:00:00Z',
        format: 'IMAX',
      });

    expect(createdRes.status).toBe(201);
    expect(createdRes.body.meta.requestId).toBeDefined();
    expect(createdRes.body.data).toMatchObject({
      movieId: MOVIE_IDS.mai,
      cinemaId: CINEMA_IDS.hcm_q1,
      auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
      startsAt: '2026-12-20T02:00:00.000Z',
      endsAt: '2026-12-20T04:11:00.000Z',
      format: 'IMAX',
      state: 'draft',
    });

    // Public GET /:showtimeId
    const showtimeId = createdRes.body.data.id as string;
    const getRes = await request(app).get(`/api/v1/showtimes/${showtimeId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(showtimeId);

    // GET invalid UUID -> 422; missing UUID -> 404
    expect((await request(app).get('/api/v1/showtimes/not-a-uuid')).status).toBe(422);
    expect((await request(app).get(`/api/v1/showtimes/${randomUUID()}`)).status).toBe(404);
  });

  it('3, 4, 5 & CT-13. Enforces overlap, exact 15m00s boundary (201), 14m59s rejection (409), and concurrent overlap safety', async () => {
    // Base showtime in hcm_q1_room2: inside_out_2 (96m) at 2026-12-21T10:00:00Z -> ends 2026-12-21T11:36:00Z
    const baseRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-21T10:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(baseRes.status).toBe(201);
    expect(baseRes.body.data.endsAt).toBe('2026-12-21T11:36:00.000Z');

    // Direct overlap -> 409 SHOWTIME_OVERLAP
    const directOverlap = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-21T10:30:00Z',
        format: '2D',
      });
    expect(directOverlap.status).toBe(409);
    expect(directOverlap.body.error.code).toBe('SHOWTIME_OVERLAP');

    // Different auditorium at exact same time -> 201
    const diffAud = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ7Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q7_room1,
        startsAt: '2026-12-21T10:30:00Z',
        format: '2D',
      });
    expect(diffAud.status).toBe(201);

    // CT-13: 14m59s after 11:36:00Z = 11:50:59Z -> 409 SHOWTIME_OVERLAP
    const bufferShort = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-21T11:50:59Z',
        format: '2D',
      });
    expect(bufferShort.status).toBe(409);
    expect(bufferShort.body.error.code).toBe('SHOWTIME_OVERLAP');

    // CT-13: Exact 15m00s after 11:36:00Z = 11:51:00Z -> 201 Created
    const exactBoundary = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-21T11:51:00Z',
        format: '2D',
      });
    expect(exactBoundary.status).toBe(201);

    // Concurrent overlapping POSTs in same auditorium -> exactly 1 succeeds (201), 1 conflicts (409)
    const [raceA, raceB] = await Promise.all([
      request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: MOVIE_IDS.inside_out_2,
          auditoriumId: AUDITORIUM_IDS.hn_bd_room1,
          startsAt: '2026-12-22T08:00:00Z',
          format: '2D',
        }),
      request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: MOVIE_IDS.inside_out_2,
          auditoriumId: AUDITORIUM_IDS.hn_bd_room1,
          startsAt: '2026-12-22T08:30:00Z',
          format: '2D',
        }),
    ]);

    const statuses = [raceA.status, raceB.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('CT-19 & List filtering. Filters showtimes by Asia/Ho_Chi_Minh local date, movie, cinema, format, state, pagination', async () => {
    // 2026-12-20T12:30:00Z = 2026-12-20 19:30:00 +07:00 (VN date 2026-12-20)
    const eveningRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        movieId: MOVIE_IDS.dune_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T12:30:00Z',
        format: '3D',
        state: 'on_sale',
      });
    expect(eveningRes.status).toBe(201);

    // 2026-12-20T17:30:00Z = 2026-12-21 00:30:00 +07:00 (VN date 2026-12-21!)
    const midnightVnRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        movieId: MOVIE_IDS.lat_mat_7,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-20T17:30:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(midnightVnRes.status).toBe(201);

    const dec20List = await request(app)
      .get('/api/v1/showtimes')
      .query({ cinemaId: CINEMA_IDS.hcm_q1, date: '2026-12-20' });
    expect(dec20List.status).toBe(200);
    const dec20Ids = (dec20List.body.data as Array<{ id: string }>).map((s) => s.id);
    expect(dec20Ids).toContain(eveningRes.body.data.id);
    expect(dec20Ids).not.toContain(midnightVnRes.body.data.id);

    const dec21List = await request(app)
      .get('/api/v1/showtimes')
      .query({ cinemaId: CINEMA_IDS.hcm_q1, date: '2026-12-21', format: '2D' });
    expect(dec21List.status).toBe(200);
    const dec21Ids = (dec21List.body.data as Array<{ id: string }>).map((s) => s.id);
    expect(dec21Ids).toContain(midnightVnRes.body.data.id);
    expect(dec21List.body.meta).toMatchObject({
      page: 1,
      pageSize: 20,
      requestId: expect.any(String),
    });

    // Bad query date -> 422
    expect((await request(app).get('/api/v1/showtimes?date=2026-02-30')).status).toBe(422);
  });

  it('6 & 7. Enforces lifecycle state machine (on_sale -> started -> completed) and rejects invalid/reverse transitions', async () => {
    const createRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-23T02:00:00Z',
        format: '2D',
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.data.id as string;

    // Invalid jump: draft -> completed -> 422
    const draftToCompleted = await request(app)
      .patch(`/api/v1/showtimes/${id}`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ state: 'completed' });
    expect(draftToCompleted.status).toBe(422);
    expect(draftToCompleted.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Valid: draft -> on_sale -> sales_paused -> on_sale -> started -> completed
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}/state`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'on_sale' })
      ).status,
    ).toBe(200);

    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'sales_paused' })
      ).status,
    ).toBe(200);

    // Invalid reverse: sales_paused -> draft -> 422
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'draft' })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'on_sale' })
      ).status,
    ).toBe(200);

    const startedRes = await request(app)
      .patch(`/api/v1/showtimes/${id}`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ state: 'started' });
    expect(startedRes.status).toBe(200);
    expect(startedRes.body.data.state).toBe('started');

    // Invalid: started -> on_sale -> 422; started -> cancel -> 422; schedule edit when started -> 422
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'on_sale' })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${id}/cancel`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ startsAt: '2026-12-23T03:00:00Z' })
      ).status,
    ).toBe(422);

    const completedRes = await request(app)
      .patch(`/api/v1/showtimes/${id}`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ state: 'completed' });
    expect(completedRes.status).toBe(200);
    expect(completedRes.body.data.state).toBe('completed');

    // Invalid reverse: completed -> started -> 422
    const revRes = await request(app)
      .patch(`/api/v1/showtimes/${id}`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ state: 'started' });
    expect(revRes.status).toBe(422);
    expect(revRes.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Because it is completed, the same auditorium time slot is free for a new showtime!
    const reuseSlot = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-23T02:00:00Z',
        format: '2D',
      });
    expect(reuseSlot.status).toBe(201);

    // Cancel unreserved showtime -> 200 cancelled, then cannot transition back to on_sale -> 422
    const cancelledRes = await request(app)
      .post(`/api/v1/showtimes/${reuseSlot.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${managerQ1Token}`);
    expect(cancelledRes.status).toBe(200);
    expect(cancelledRes.body.data.state).toBe('cancelled');
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${reuseSlot.body.data.id}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ state: 'on_sale' })
      ).status,
    ).toBe(422);
  });

  it('8 & 9. Enforces pricing RBAC (incl. dual-role isolation) and computes exact integer VND quotes', async () => {
    const createRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-24T02:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(createRes.status).toBe(201);
    const showtimeId = createRes.body.data.id as string;

    const validPricesBody = {
      prices: [
        { seatType: 'standard', amountVnd: 85000 },
        { seatType: 'vip', amountVnd: 120000 },
        { seatType: 'couple', amountVnd: 150000 },
      ],
    };

    // Unauth -> 401
    expect(
      (await request(app).put(`/api/v1/showtimes/${showtimeId}/prices`).send(validPricesBody))
        .status,
    ).toBe(401);

    // Customer -> 403
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${customerToken}`)
          .send(validPricesBody)
      ).status,
    ).toBe(403);

    // Staff -> 403 (even for own cinema)
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${staffQ1Token}`)
          .send(validPricesBody)
      ).status,
    ).toBe(403);

    // Out-of-scope manager (Q7) -> 403
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${managerQ7Token}`)
          .send(validPricesBody)
      ).status,
    ).toBe(403);

    // Dual-role (staff@Q1 + manager@Q7) MUST get 403 on Q1 pricing!
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${dualRoleToken}`)
          .send(validPricesBody)
      ).status,
    ).toBe(403);

    // Negative & floating-point VND amounts rejected -> 422
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ prices: [{ seatType: 'standard', amountVnd: -1 }] })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${showtimeId}/prices`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ prices: [{ seatType: 'standard', amountVnd: 85000.5 }] })
      ).status,
    ).toBe(422);

    // In-scope manager@Q1 succeeds -> 200
    const putRes = await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send(validPricesBody);
    expect(putRes.status).toBe(200);
    expect(putRes.body.data).toHaveLength(3);

    // Zero VND is allowed (BIGINT >= 0), and upsert updates existing row
    const zeroUpsert = await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ prices: [{ seatType: 'standard', amountVnd: 0 }] });
    expect(zeroUpsert.status).toBe(200);

    // Restore standard = 85000
    await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ prices: [{ seatType: 'standard', amountVnd: 85000 }] });

    // Public GET prices -> 200
    const getPrices = await request(app).get(`/api/v1/showtimes/${showtimeId}/prices`);
    expect(getPrices.status).toBe(200);
    expect(getPrices.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ seatType: 'standard', amountVnd: 85000 }),
        expect.objectContaining({ seatType: 'vip', amountVnd: 120000 }),
        expect.objectContaining({ seatType: 'couple', amountVnd: 150000 }),
      ]),
    );

    // Quote validation errors: empty, duplicate, >8, wrong auditorium, unknown seat
    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${showtimeId}/quote`)
          .send({ seatIds: [] })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${showtimeId}/quote`)
          .send({ seatIds: [seatId(1), seatId(1)] })
      ).status,
    ).toBe(422);

    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${showtimeId}/quote`)
          .send({
            seatIds: [
              seatId(1),
              seatId(2),
              seatId(3),
              seatId(4),
              seatId(5),
              seatId(6),
              seatId(7),
              seatId(8),
              seatId(9),
            ],
          })
      ).status,
    ).toBe(422);

    // Seat 25 belongs to hcm_q1_room2 (wrong auditorium) -> 422
    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${showtimeId}/quote`)
          .send({ seatIds: [seatId(25)] })
      ).status,
    ).toBe(422);

    // Unknown seat UUID -> 404
    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${showtimeId}/quote`)
          .send({ seatIds: [randomUUID()] })
      ).status,
    ).toBe(404);

    // Valid quote: 1 standard (85000) + 1 vip (120000) + 2 couple (2 * 150000) = 505000
    const quoteRes = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/quote`)
      .send({ seatIds: [seatId(1), seatId(13), seatId(21), seatId(22)] });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data).toEqual({
      showtimeId,
      currency: 'VND',
      totalVnd: 505000,
      items: [
        { seatId: seatId(1), seatType: 'standard', unitPriceVnd: 85000 },
        { seatId: seatId(13), seatType: 'vip', unitPriceVnd: 120000 },
        { seatId: seatId(21), seatType: 'couple', unitPriceVnd: 150000 },
        { seatId: seatId(22), seatType: 'couple', unitPriceVnd: 150000 },
      ],
    });
    expect(Number.isSafeInteger(quoteRes.body.data.totalVnd)).toBe(true);

    // Verify exported boundary calculateSeatQuote works identically
    const directQuote = await calculateSeatQuote(showtimeId, [seatId(1), seatId(13)]);
    expect(directQuote.totalVnd).toBe(205000);
  });

  it('10, 11, 12, 13 & 14. Seat availability precedence, DB-clock hold expiry without cleanup, and active reservation edit guard', async () => {
    const db = getDb();

    // Create showtime in hcm_q1_room1
    const showtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.mai,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: '2026-12-25T02:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(showtimeRes.status).toBe(201);
    const showtimeId = showtimeRes.body.data.id as string;

    // Before pricing configured -> GET /seats returns priceVnd: 0 and quote returns 422 PRICE_NOT_CONFIGURED
    const unpricedSeats = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(unpricedSeats.status).toBe(200);
    expect(unpricedSeats.body.data).toHaveLength(24);
    expect(unpricedSeats.body.data[0].priceVnd).toBe(0);

    const missingPriceQuote = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/quote`)
      .send({ seatIds: [seatId(1)] });
    expect(missingPriceQuote.status).toBe(422);
    expect(missingPriceQuote.body.error.code).toBe('PRICE_NOT_CONFIGURED');

    // Configure prices
    await request(app)
      .put(`/api/v1/showtimes/${showtimeId}/prices`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        prices: [
          { seatType: 'standard', amountVnd: 90000 },
          { seatType: 'vip', amountVnd: 130000 },
          { seatType: 'couple', amountVnd: 160000 },
        ],
      });

    // Temporarily mark seat 2 inactive to verify 'unavailable' status
    await db('core.seats').where('id', seatId(2)).update({ is_active: false });

    try {
      // Seed:
      // - Seat 3: active unexpired hold (expires in 1.5s)
      // - Seat 4: released hold (must appear available!)
      // - Seat 5: active allocation (sold) + also a hold row (precedence: sold > held!)
      // - Seat 6: cancelled allocation (must appear available!)
      const activeGroupId = randomUUID();
      const releasedGroupId = randomUUID();
      const confirmedGroupId = randomUUID();
      const cancelledBookingGroupId = randomUUID();
      const confirmedBookingId = randomUUID();
      const cancelledBookingId = randomUUID();

      await db.raw(
        `
        INSERT INTO core.seat_hold_groups (id, showtime_id, owner_ref, status, expires_at, released_at)
        VALUES
          (?, ?, 'user:test-1', 'active', transaction_timestamp() + interval '1500 milliseconds', NULL),
          (?, ?, 'user:test-2', 'released', transaction_timestamp() + interval '300 seconds', transaction_timestamp()),
          (?, ?, 'user:test-3', 'confirmed', transaction_timestamp() + interval '300 seconds', NULL),
          (?, ?, 'user:test-4', 'confirmed', transaction_timestamp() + interval '300 seconds', NULL)
        `,
        [activeGroupId, showtimeId, releasedGroupId, showtimeId, confirmedGroupId, showtimeId, cancelledBookingGroupId, showtimeId],
      );

      await db.raw(
        `
        INSERT INTO core.seat_holds (hold_group_id, showtime_id, auditorium_id, seat_id, status, expires_at)
        VALUES
          (?, ?, ?, ?, 'active', transaction_timestamp() + interval '1500 milliseconds'),
          (?, ?, ?, ?, 'released', transaction_timestamp() + interval '300 seconds'),
          (?, ?, ?, ?, 'confirmed', transaction_timestamp() + interval '300 seconds')
        `,
        [
          activeGroupId,
          showtimeId,
          AUDITORIUM_IDS.hcm_q1_room1,
          seatId(3),
          releasedGroupId,
          showtimeId,
          AUDITORIUM_IDS.hcm_q1_room1,
          seatId(4),
          confirmedGroupId,
          showtimeId,
          AUDITORIUM_IDS.hcm_q1_room1,
          seatId(5),
        ],
      );

      await db.raw(
        `
        INSERT INTO core.bookings (id, booking_code, user_id, contact_name, contact_email, hold_group_id, idempotency_key, status, total_vnd, expires_at, confirmed_at, cancelled_at)
        VALUES
          (?, 'BKSH0201', ?, 'Buyer One', 'buyer1@cinema.test', ?, 'idem-1', 'confirmed', 90000, transaction_timestamp() + interval '300 seconds', transaction_timestamp(), NULL),
          (?, 'BKSH0202', ?, 'Buyer Two', 'buyer2@cinema.test', ?, 'idem-2', 'cancelled', 90000, transaction_timestamp() + interval '300 seconds', NULL, transaction_timestamp())
        `,
        [confirmedBookingId, customerUserId, confirmedGroupId, cancelledBookingId, customerUserId, cancelledBookingGroupId],
      );

      await db.raw(
        `
        INSERT INTO core.seat_allocations (showtime_id, auditorium_id, seat_id, booking_id, hold_group_id, status, confirmed_at, cancelled_at)
        VALUES
          (?, ?, ?, ?, ?, 'active', transaction_timestamp(), NULL),
          (?, ?, ?, ?, ?, 'cancelled', transaction_timestamp(), transaction_timestamp())
        `,
        [
          showtimeId,
          AUDITORIUM_IDS.hcm_q1_room1,
          seatId(5),
          confirmedBookingId,
          confirmedGroupId,
          showtimeId,
          AUDITORIUM_IDS.hcm_q1_room1,
          seatId(6),
          cancelledBookingId,
          cancelledBookingGroupId,
        ],
      );

      // Before expiry: check seat statuses, couplePairId, priceVnd
      const seatsBeforeRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
      expect(seatsBeforeRes.status).toBe(200);
      const seatMapBefore = new Map(
        (
          seatsBeforeRes.body.data as Array<{
            id: string;
            row: string;
            number: number;
            type: string;
            status: string;
            priceVnd: number;
            couplePairId: string | null;
          }>
        ).map((s) => [s.id, s]),
      );

      expect(seatMapBefore.get(seatId(1))).toMatchObject({
        status: 'available',
        priceVnd: 90000,
        couplePairId: null,
      });
      expect(seatMapBefore.get(seatId(2))?.status).toBe('unavailable');
      expect(seatMapBefore.get(seatId(3))?.status).toBe('held');
      expect(seatMapBefore.get(seatId(4))?.status).toBe('available');
      expect(seatMapBefore.get(seatId(5))?.status).toBe('sold');
      expect(seatMapBefore.get(seatId(6))?.status).toBe('available');
      expect(seatMapBefore.get(seatId(21))).toMatchObject({
        type: 'couple',
        status: 'available',
        priceVnd: 160000,
        couplePairId: SEAT_PAIR_IDS.pair1_aud1,
      });

      // #14: With active reservations, unsafe edits & cancel must fail with 409
      const blockedReschedule = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerQ1Token}`)
        .send({ startsAt: '2026-12-25T03:00:00Z' });
      expect(blockedReschedule.status).toBe(409);
      expect(blockedReschedule.body.error.code).toBe('SHOWTIME_HAS_ACTIVE_RESERVATIONS');

      const blockedFormat = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerQ1Token}`)
        .send({ format: '3D' });
      expect(blockedFormat.status).toBe(409);

      const blockedCancel = await request(app)
        .post(`/api/v1/showtimes/${showtimeId}/cancel`)
        .set('Authorization', `Bearer ${managerQ1Token}`);
      expect(blockedCancel.status).toBe(409);

      // Normal lifecycle progression (on_sale -> sales_paused -> on_sale -> started -> completed) IS allowed with active reservations!
      expect(
        (
          await request(app)
            .patch(`/api/v1/showtimes/${showtimeId}`)
            .set('Authorization', `Bearer ${managerQ1Token}`)
            .send({ state: 'sales_paused' })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/showtimes/${showtimeId}`)
            .set('Authorization', `Bearer ${managerQ1Token}`)
            .send({ state: 'on_sale' })
        ).status,
      ).toBe(200);

      // Quote on inactive seat 2 must fail with 422 SEAT_INACTIVE
      const inactiveSeatQuote = await request(app)
        .post(`/api/v1/showtimes/${showtimeId}/quote`)
        .send({ seatIds: [seatId(2)] });
      expect(inactiveSeatQuote.status).toBe(422);
      expect(inactiveSeatQuote.body.error.code).toBe('SEAT_INACTIVE');

      // #13: Wait for the 1500ms hold on seat 3 to expire on PG clock without running any cleanup job
      await new Promise((resolve) => setTimeout(resolve, 1800));

      const seatsAfterExpiry = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
      expect(seatsAfterExpiry.status).toBe(200);
      const seatMapAfter = new Map(
        (seatsAfterExpiry.body.data as Array<{ id: string; status: string }>).map((s) => [
          s.id,
          s,
        ]),
      );
      // Even though seat_holds.status is still 'active' in DB, expired hold MUST NOT block availability
      expect(seatMapAfter.get(seatId(3))?.status).toBe('available');
      // Sold seat 5 remains sold
      expect(seatMapAfter.get(seatId(5))?.status).toBe('sold');

      // Transition on_sale -> started -> completed while active allocation & confirmed booking exist -> 200
      expect(
        (
          await request(app)
            .patch(`/api/v1/showtimes/${showtimeId}`)
            .set('Authorization', `Bearer ${managerQ1Token}`)
            .send({ state: 'started' })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/showtimes/${showtimeId}`)
            .set('Authorization', `Bearer ${managerQ1Token}`)
            .send({ state: 'completed' })
        ).status,
      ).toBe(200);
    } finally {
      await db('core.seats').where('id', seatId(2)).update({ is_active: true });
    }

    // Separate showtime with ONLY an expiring hold (no active allocation/booking) verifies PATCH unblocks once hold expires
    const expOnlyShowtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-26T02:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(expOnlyShowtimeRes.status).toBe(201);
    const expShowtimeId = expOnlyShowtimeRes.body.data.id as string;

    const expGroupId = randomUUID();
    await db.raw(
      `
      INSERT INTO core.seat_hold_groups (id, showtime_id, owner_ref, status, expires_at)
      VALUES (?, ?, 'user:expiring', 'active', transaction_timestamp() + interval '1200 milliseconds')
      `,
      [expGroupId, expShowtimeId],
    );
    await db.raw(
      `
      INSERT INTO core.seat_holds (hold_group_id, showtime_id, auditorium_id, seat_id, status, expires_at)
      VALUES (?, ?, ?, ?, 'active', transaction_timestamp() + interval '1200 milliseconds')
      `,
      [expGroupId, expShowtimeId, AUDITORIUM_IDS.hcm_q1_room2, seatId(25)],
    );

    // Before expiry -> blocked (409)
    expect(
      (
        await request(app)
          .patch(`/api/v1/showtimes/${expShowtimeId}`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({ startsAt: '2026-12-26T04:00:00Z' })
      ).status,
    ).toBe(409);

    // After expiry (no cleanup job run) -> reschedule succeeds (200) and cancel succeeds (200)!
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const unblockedReschedule = await request(app)
      .patch(`/api/v1/showtimes/${expShowtimeId}`)
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({ startsAt: '2026-12-26T04:00:00Z' });
    expect(unblockedReschedule.status).toBe(200);
    expect(unblockedReschedule.body.data.startsAt).toBe('2026-12-26T04:00:00.000Z');

    const unblockedCancel = await request(app)
      .post(`/api/v1/showtimes/${expShowtimeId}/cancel`)
      .set('Authorization', `Bearer ${managerQ1Token}`);
    expect(unblockedCancel.status).toBe(200);
    expect(unblockedCancel.body.data.state).toBe('cancelled');

    // Separate showtime with a pending_payment booking (even without active seat_hold/allocation) blocks cancel/reschedule -> 409
    const pendingBkShowtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerQ1Token}`)
      .send({
        movieId: MOVIE_IDS.inside_out_2,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room2,
        startsAt: '2026-12-27T02:00:00Z',
        format: '2D',
        state: 'on_sale',
      });
    expect(pendingBkShowtimeRes.status).toBe(201);
    const pendingBkShowtimeId = pendingBkShowtimeRes.body.data.id as string;

    const pendingGroupId = randomUUID();
    await db.raw(
      `
      INSERT INTO core.seat_hold_groups (id, showtime_id, owner_ref, status, expires_at)
      VALUES (?, ?, 'user:pending', 'confirmed', transaction_timestamp() + interval '300 seconds')
      `,
      [pendingGroupId, pendingBkShowtimeId],
    );
    await db.raw(
      `
      INSERT INTO core.bookings (id, booking_code, user_id, contact_name, contact_email, hold_group_id, idempotency_key, status, total_vnd, expires_at)
      VALUES (?, 'BKSH0299', ?, 'Pending Buyer', 'pending@cinema.test', ?, 'idem-pending', 'pending_payment', 90000, transaction_timestamp() + interval '300 seconds')
      `,
      [randomUUID(), customerUserId, pendingGroupId],
    );

    const blockedByPendingBooking = await request(app)
      .post(`/api/v1/showtimes/${pendingBkShowtimeId}/cancel`)
      .set('Authorization', `Bearer ${managerQ1Token}`);
    expect(blockedByPendingBooking.status).toBe(409);
    expect(blockedByPendingBooking.body.error.code).toBe('SHOWTIME_HAS_ACTIVE_RESERVATIONS');

    // Missing & invalid showtimeId handling across pricing & seats endpoints
    const missingId = randomUUID();
    expect((await request(app).get(`/api/v1/showtimes/${missingId}/prices`)).status).toBe(404);
    expect((await request(app).get('/api/v1/showtimes/bad-uuid/prices')).status).toBe(422);
    expect((await request(app).get(`/api/v1/showtimes/${missingId}/seats`)).status).toBe(404);
    expect((await request(app).get('/api/v1/showtimes/bad-uuid/seats')).status).toBe(422);
    expect(
      (
        await request(app)
          .post(`/api/v1/showtimes/${missingId}/quote`)
          .send({ seatIds: [seatId(1)] })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .put(`/api/v1/showtimes/${pendingBkShowtimeId}/prices`)
          .set('Authorization', `Bearer ${managerQ1Token}`)
          .send({
            prices: [
              { seatType: 'standard', amountVnd: 80000 },
              { seatType: 'standard', amountVnd: 90000 },
            ],
          })
      ).status,
    ).toBe(422);
  });
});
