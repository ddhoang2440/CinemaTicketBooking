import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signServiceJwt } from '@cinema/shared-utils';
import { ROLE_IDS } from '../db/seeds/00_roles.js';
import { AUDITORIUM_IDS, CINEMA_IDS } from '../db/seeds/01_catalog.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/common/utils/hash.util.js';
import { signAccessToken, signServiceToken } from '../src/common/utils/jwt.util.js';
import { closeDb, getDb } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { paymentClient } from '../src/modules/bookings/payment.client.js';
import {
  initCinemaSchemasAndExtensions,
  startDisposablePg17,
  type DisposablePg17Container,
} from './helpers/pg17-container.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../db/migrations');
const seedsDir = path.resolve(__dirname, '../db/seeds');

describe('Canonical Auth Cross-Module Integration (Real Login -> TV1/TV2/TV3 Endpoints, PG17)', () => {
  const app = createApp();

  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const password = 'StrongPassword!123';
  const adminId = '44444444-4444-4444-8444-444444444401';
  const staffQ1Id = '44444444-4444-4444-8444-444444444402';
  const customerId = '44444444-4444-4444-8444-444444444403';

  const adminEmail = 'cross.admin@cinema.test';
  const staffQ1Email = 'cross.staff.q1@cinema.test';
  const customerEmail = 'cross.customer@cinema.test';

  let adminLoginToken = '';
  let staffQ1LoginToken = '';
  let customerLoginToken = '';
  let seededShowtimeId = '';
  let seededSeatId = '';

  beforeAll(async () => {
    container = await startDisposablePg17();
    expect(container.port).not.toBe(5432);

    testDbName = `auth_cross_module_${Date.now()}`;
    adminClient = new Client({ connectionString: container.adminUrl });
    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE "${testDbName}" TEMPLATE template0`);

    const testDbUrl = container.buildDatabaseUrl(testDbName);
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
    const passwordHash = await hashPassword(password);

    await db('core.users').insert([
      {
        id: adminId,
        email: adminEmail,
        password_hash: passwordHash,
        full_name: 'Cross Admin',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.admin,
      },
      {
        id: staffQ1Id,
        email: staffQ1Email,
        password_hash: passwordHash,
        full_name: 'Cross Staff Q1',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: customerId,
        email: customerEmail,
        password_hash: passwordHash,
        full_name: 'Cross Customer',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.customer,
      },
    ]);

    await db('core.user_roles').insert([
      { user_id: adminId, role_id: ROLE_IDS.admin, cinema_id: null },
      { user_id: staffQ1Id, role_id: ROLE_IDS.staff, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: customerId, role_id: ROLE_IDS.customer, cinema_id: null },
    ]);

    const movieRow = await db('core.movies').select<{ id: string }>('id').first();
    expect(movieRow).toBeDefined();

    seededShowtimeId = randomUUID();
    const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 120 * 60 * 1000);
    await db('core.showtimes').insert({
      id: seededShowtimeId,
      movie_id: movieRow!.id,
      cinema_id: CINEMA_IDS.hcm_q1,
      auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
      starts_at: startAt.toISOString(),
      ends_at: endAt.toISOString(),
      format: '2D',
      state: 'on_sale',
    });

    await db('core.ticket_prices').insert({
      id: randomUUID(),
      showtime_id: seededShowtimeId,
      seat_type: 'standard',
      amount_vnd: 90000,
    });

    const seatRow = await db('core.seats')
      .where({
        auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
        seat_type: 'standard',
        is_active: true,
        couple_pair_id: null,
      })
      .select<{ id: string }>('id')
      .first();
    expect(seatRow).toBeDefined();
    seededSeatId = seatRow!.id;

    const [adminRes, staffRes, customerRes] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: adminEmail, password }),
      request(app).post('/api/v1/auth/login').send({ email: staffQ1Email, password }),
      request(app).post('/api/v1/auth/login').send({ email: customerEmail, password }),
    ]);

    expect(adminRes.status).toBe(200);
    expect(staffRes.status).toBe(200);
    expect(customerRes.status).toBe(200);

    adminLoginToken = adminRes.body.data.accessToken;
    staffQ1LoginToken = staffRes.body.data.accessToken;
    customerLoginToken = customerRes.body.data.accessToken;
  }, 60_000);

  afterAll(async () => {
    await closeDb();
    process.env.DATABASE_URL = previousDatabaseUrl;

    if (testDb) {
      await testDb.destroy();
    }
    if (adminClient) {
      await adminClient.query(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`).catch(() => {});
      await adminClient.end();
    }
    if (container) {
      await container.stop();
    }
  });

  it('1. Login token accesses TV2 Movies/Catalog API (admin creates movie)', async () => {
    const res = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminLoginToken}`)
      .send({
        title: `Integration Movie ${randomUUID().slice(0, 6)}`,
        synopsis: 'Cross-module auth test movie',
        durationMin: 120,
        releaseDate: '2026-12-01',
        ageRating: 'C13',
        status: 'now_showing',
      });

    expect(res.status).toBe(201);
  });

  it('2. Login token accesses TV3 Showtime API (staff creates showtime in assigned cinema)', async () => {
    const startAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const movieRow = await getDb()('core.movies').select<{ id: string }>('id').first();

    const res = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1LoginToken}`)
      .send({
        movieId: movieRow!.id,
        cinemaId: CINEMA_IDS.hcm_q1,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: startAt.toISOString(),
        format: '2D',
        state: 'draft',
      });

    expect(res.status).toBe(201);
  });

  it('3. Login token accesses TV3 Seat Hold API (customer creates and releases hold)', async () => {
    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .set('Idempotency-Key', `cross-hold-${randomUUID()}`)
      .send({
        showtimeId: seededShowtimeId,
        seatIds: [seededSeatId],
      });

    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.id as string;

    const releaseRes = await request(app)
      .delete(`/api/v1/seat-holds/${holdId}`)
      .set('Authorization', `Bearer ${customerLoginToken}`);
    expect(releaseRes.status).toBe(204);
  });

  it('4 & 7. Customer cannot call Admin/Manager endpoints (403 FORBIDDEN)', async () => {
    const cinemaRes = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .send({ name: 'Unauthorized Cinema', city: 'HCM', address: '123 Test', slug: 'unauth-cinema' });
    expect(cinemaRes.status).toBe(403);

    const movieRes = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .send({ title: 'Unauthorized Movie' });
    expect(movieRes.status).toBe(403);

    const showtimeRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .send({});
    expect(showtimeRes.status).toBe(403);
  });

  it('5. Staff cannot access unauthorized cinemas (403 FORBIDDEN)', async () => {
    const startAt = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const movieRow = await getDb()('core.movies').select<{ id: string }>('id').first();

    const res = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1LoginToken}`)
      .send({
        movieId: movieRow!.id,
        cinemaId: CINEMA_IDS.hn_ba_dinh,
        auditoriumId: AUDITORIUM_IDS.hn_bd_room1,
        startsAt: startAt.toISOString(),
        format: '2D',
        state: 'draft',
      });

    expect(res.status).toBe(403);
  });

  it('6. Invalid or expired JWT returns 401 across TV1/TV2/TV3 endpoints', async () => {
    const expiredToken = signAccessToken({
      userId: customerId,
      role: 'customer',
      expiresInSeconds: -30,
    });

    for (const token of ['invalid.jwt.token', expiredToken]) {
      const [meRes, movieRes, showtimeRes, holdRes] = await Promise.all([
        request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`),
        request(app).post('/api/v1/movies').set('Authorization', `Bearer ${token}`).send({}),
        request(app).post('/api/v1/showtimes').set('Authorization', `Bearer ${token}`).send({}),
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `expired-${randomUUID()}`)
          .send({ showtimeId: seededShowtimeId, seatIds: [seededSeatId] }),
      ]);
      expect(meRes.status).toBe(401);
      expect(movieRes.status).toBe(401);
      expect(showtimeRes.status).toBe(401);
      expect(holdRes.status).toBe(401);
    }
  });

  it('7b. Complete Real-JWT Customer Journey: Login -> Browse Showtimes/Seats -> Hold -> Booking -> Payment -> Ticket -> Cancel + Guest Rejection', async () => {
    vi.spyOn(paymentClient, 'refund').mockResolvedValueOnce(undefined);

    // Browse showtime & seat availability
    const showtimesRes = await request(app).get('/api/v1/showtimes').query({ cinemaId: CINEMA_IDS.hcm_q1 });
    expect(showtimesRes.status).toBe(200);
    const seatsRes = await request(app).get(`/api/v1/showtimes/${seededShowtimeId}/seats`);
    expect(seatsRes.status).toBe(200);

    // Anonymous and guest headers must be rejected (401) on member-only endpoints
    expect(
      (
        await request(app)
          .post('/api/v1/seat-holds')
          .set('X-Guest-Session', 'guest-session-blocked-001')
          .set('Idempotency-Key', `guest-hold-${randomUUID()}`)
          .send({ showtimeId: seededShowtimeId, seatIds: [seededSeatId] })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/bookings')
          .set('X-Guest-Session', 'guest-session-blocked-001')
          .set('Idempotency-Key', `guest-bk-${randomUUID()}`)
          .send({
            holdGroupId: randomUUID(),
            contact: { fullName: 'Guest Blocked', email: 'guest@cinema.test' },
          })
      ).status,
    ).toBe(401);

    // Member creates hold with real login Bearer token
    const holdRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .set('Idempotency-Key', `journey-hold-${randomUUID()}`)
      .send({ showtimeId: seededShowtimeId, seatIds: [seededSeatId] });
    expect(holdRes.status).toBe(201);
    const holdGroupId = holdRes.body.data.id as string;

    // Member creates booking with real login Bearer token
    const bookingRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .set('Idempotency-Key', `journey-bk-${randomUUID()}`)
      .send({
        holdGroupId,
        contact: { fullName: 'Cross Customer', email: customerEmail },
      });
    expect(bookingRes.status).toBe(201);
    const bookingId = bookingRes.body.data.id as string;
    const totalVnd = bookingRes.body.data.totalVnd as number;

    // Simulated payment result via internal service JWT confirms booking & issues ticket
    const payToken = signServiceJwt({
      sub: 'payment-service',
      aud: 'core-service',
      scope: ['booking:payment-result'],
      secret: env.SERVICE_JWT_SECRET,
    });
    const payRes = await request(app)
      .post(`/internal/bookings/${bookingId}/payment-result`)
      .set('Authorization', `Bearer ${payToken}`)
      .send({
        paymentId: randomUUID(),
        eventId: `evt_${randomUUID().slice(0, 8)}`,
        status: 'succeeded',
        amountVnd: totalVnd,
        idempotencyKey: `pay-${randomUUID()}`,
      });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.bookingStatus).toBe('confirmed');

    // Lookup booking & retrieve QR ticket with real login Bearer token
    const lookupRes = await request(app)
      .get('/api/v1/bookings/lookup')
      .query({ code: bookingRes.body.data.bookingCode })
      .set('Authorization', `Bearer ${customerLoginToken}`);
    expect(lookupRes.status).toBe(200);
    const ticketId = lookupRes.body.data.tickets[0].id as string;

    const ticketRes = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${customerLoginToken}`);
    expect(ticketRes.status).toBe(200);
    expect(ticketRes.body.data.qrCode).toEqual(expect.any(String));

    // Another customer (staffQ1 acting as user) cannot access ticket or cancel booking
    const otherTicketRes = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${staffQ1LoginToken}`);
    expect(otherTicketRes.status).toBe(404);
    const otherCancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${staffQ1LoginToken}`);
    expect(otherCancelRes.status).toBe(404);

    // Owner cancels eligible booking (>= 120 mins before showtime)
    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerLoginToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('cancelled');
  });

  it('8. Role changes and disabled accounts are enforced immediately by authoritative DB policy (TV2 & TV3)', async () => {
    const db = getDb();

    // Downgrade admin -> customer in DB while adminLoginToken is still valid -> TV2 authorize() must return 403
    await db('core.users').where({ id: adminId }).update({ role_id: ROLE_IDS.customer });
    await db('core.user_roles').where({ user_id: adminId }).update({ role_id: ROLE_IDS.customer, cinema_id: null });

    const downgradedAdminRes = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminLoginToken}`)
      .send({
        title: 'Revoked Admin Movie',
        durationMin: 100,
        ageRating: 'P',
        status: 'now_showing',
      });
    expect(downgradedAdminRes.status).toBe(403);

    // Downgrade staffQ1 -> customer in DB while staffQ1LoginToken is still valid
    await db('core.users').where({ id: staffQ1Id }).update({ role_id: ROLE_IDS.customer });
    await db('core.user_roles').where({ user_id: staffQ1Id }).update({ role_id: ROLE_IDS.customer, cinema_id: null });

    const downgradedRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${staffQ1LoginToken}`)
      .send({
        movieId: randomUUID(),
        cinemaId: CINEMA_IDS.hcm_q1,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString(),
        format: '2D',
        state: 'draft',
      });
    expect(downgradedRes.status).toBe(403);

    // Disable customer account in DB -> existing customerLoginToken must return 401
    await db('core.users').where({ id: customerId }).update({ status: 'disabled' });
    const suspendedRes = await request(app)
      .post('/api/v1/seat-holds')
      .set('Authorization', `Bearer ${customerLoginToken}`)
      .set('Idempotency-Key', `suspended-${randomUUID()}`)
      .send({ showtimeId: seededShowtimeId, seatIds: [seededSeatId] });
    expect(suspendedRes.status).toBe(401);
  });

  it('9. Internal service tokens cannot be used as customer access tokens (401)', async () => {
    const serviceToken = signServiceToken('core:holds:confirm', 'core-service');

    const [meRes, movieRes, showtimeRes, holdRes] = await Promise.all([
      request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${serviceToken}`),
      request(app).post('/api/v1/movies').set('Authorization', `Bearer ${serviceToken}`).send({}),
      request(app).post('/api/v1/showtimes').set('Authorization', `Bearer ${serviceToken}`).send({}),
      request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${serviceToken}`)
        .set('Idempotency-Key', `svc-${randomUUID()}`)
        .send({ showtimeId: seededShowtimeId, seatIds: [seededSeatId] }),
    ]);

    expect(meRes.status).toBe(401);
    expect(movieRes.status).toBe(401);
    expect(showtimeRes.status).toBe(401);
    expect(holdRes.status).toBe(401);
  });
});
