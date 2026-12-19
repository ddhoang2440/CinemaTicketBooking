import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { signServiceJwt } from '@cinema/shared-utils';
import type { paymentClient } from '../src/modules/bookings/payment.client.js';

/**
 * BO-04 booking read endpoints: GET /bookings/me and GET /bookings/:bookingId.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

// Needs a PostgreSQL URL with CREATEDB; the suite creates and drops its own database.
const adminUrl = process.env.BO01_TEST_DATABASE_URL;

const SERVICE_JWT_SECRET = 'bo04_test_service_jwt_secret_0123456789';
const QR_TOKEN_SECRET = 'bo04_test_qr_token_secret_0123456789ab';

const coreServiceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const initSql = path.resolve(
  coreServiceDir,
  '../../infrastructure/docker/postgres/init/01-init-schemas.sql',
);

const hex = (bytes = 4): string => randomBytes(bytes).toString('hex');

function urlForDatabase(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

describe.skipIf(!adminUrl)('BO-04 booking read endpoints', () => {
  const dbName = `bo04_core_${hex()}`;
  let admin: pg.Client;
  let knex: Knex;
  let app: Express;
  let closeAppDb: () => Promise<void>;
  let getPayment: MockInstance<typeof paymentClient.getPaymentByBooking>;
  let signToken: (userId: string) => string;

  let movieId: string;
  let cinemaId: string;
  let popcornId: string;
  let seatCounter = 1;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName}" ENCODING 'UTF8' TEMPLATE template0`);
    const dbUrl = urlForDatabase(adminUrl ?? '', dbName);

    const initClient = new pg.Client({ connectionString: dbUrl });
    await initClient.connect();
    await initClient.query(readFileSync(initSql, 'utf8'));
    await initClient.end();

    knex = knexFactory({
      client: 'pg',
      connection: dbUrl,
      searchPath: ['core', 'public'],
      pool: { min: 1, max: 5 },
      migrations: {
        directory: path.join(coreServiceDir, 'db', 'migrations'),
        schemaName: 'core',
        tableName: 'knex_migrations',
        extension: 'ts',
        loadExtensions: ['.ts'],
      },
    });
    await knex.migrate.latest();

    // env is parsed at import time, so configure it before loading the app.
    process.env.DATABASE_URL = dbUrl;
    process.env.SERVICE_JWT_SECRET = SERVICE_JWT_SECRET;
    process.env.QR_TOKEN_SECRET = QR_TOKEN_SECRET;
    const { createApp } = await import('../src/app.js');
    const { closeDb } = await import('../src/config/database.js');
    const { paymentClient } = await import('../src/modules/bookings/payment.client.js');
    const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
    closeAppDb = closeDb;
    getPayment = vi.spyOn(paymentClient, 'getPaymentByBooking').mockResolvedValue(null);
    signToken = (userId) => signAccessToken({ userId, role: 'customer' });
    app = createApp();

    const [movie] = await knex('core.movies')
      .insert({ title: 'BO-04 Movie', duration_min: 120, status: 'active' })
      .returning('id');
    movieId = movie.id as string;
    const [cinema] = await knex('core.cinemas')
      .insert({ name: 'BO-04 Cinema', address: '1 Lê Lợi', city: 'HCM', status: 'active' })
      .returning('id');
    cinemaId = cinema.id as string;
    const [popcorn] = await knex('core.concessions')
      .insert({ name: 'Popcorn', unit_price_vnd: 50000, is_available: true })
      .returning('id');
    popcornId = popcorn.id as string;
  }, 60_000);

  afterAll(async () => {
    await closeAppDb?.();
    await knex?.destroy();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await admin.end();
    }
  }, 30_000);

  // ---- fixtures -------------------------------------------------------------------------

  async function newUser(): Promise<string> {
    const [u] = await knex('core.users')
      .insert({
        email: `bo04_${hex()}@cinema.local`,
        password_hash: 'x',
        full_name: 'BO-04',
        status: 'active',
        is_verified: true,
      })
      .returning('id');
    return u.id as string;
  }

  /** Auditorium with two standard seats and a showtime starting `startsIn` from the DB clock. */
  async function newBooking(userId: string, startsIn = '5 hours') {
    const [aud] = await knex('core.auditoriums')
      .insert({
        cinema_id: cinemaId,
        name: `Hall ${hex()}`,
        total_seats: 10,
        supported_formats: ['2D'],
        status: 'active',
      })
      .returning('id');
    const seatIds: string[] = [];
    for (let i = 0; i < 2; i++) {
      const [row] = await knex('core.seats')
        .insert({
          auditorium_id: aud.id,
          row_label: 'D',
          seat_number: seatCounter++,
          seat_type: 'standard',
        })
        .returning('id');
      seatIds.push(row.id as string);
    }
    const [showtime] = await knex('core.showtimes')
      .insert({
        movie_id: movieId,
        cinema_id: cinemaId,
        auditorium_id: aud.id,
        starts_at: knex.raw('now() + ?::interval', [startsIn]),
        ends_at: knex.raw("now() + ?::interval + interval '2 hours'", [startsIn]),
        format: '2D',
        state: 'on_sale',
      })
      .returning('id');
    await knex('core.ticket_prices').insert({
      showtime_id: showtime.id,
      seat_type: 'standard',
      amount_vnd: 100000,
    });
    const [group] = await knex('core.seat_hold_groups')
      .insert({
        showtime_id: showtime.id,
        owner_ref: `user:${userId}`,
        status: 'active',
        created_at: knex.raw("now() - interval '1 hour'"),
        expires_at: knex.raw("now() + interval '5 minutes'"),
      })
      .returning('id');
    await knex('core.seat_holds').insert(
      seatIds.map((seatId) => ({
        hold_group_id: group.id,
        showtime_id: showtime.id,
        auditorium_id: aud.id,
        seat_id: seatId,
        status: 'active',
        created_at: knex.raw("now() - interval '1 hour'"),
        expires_at: knex.raw("now() + interval '5 minutes'"),
      })),
    );
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${signToken(userId)}`)
      .set('Idempotency-Key', `idem-${hex(6)}`)
      .send({
        holdGroupId: group.id,
        contact: { fullName: 'Nguyễn Văn A', email: 'a@cinema.local' },
        concessions: [{ concessionId: popcornId, quantity: 2 }],
      });
    expect(res.status).toBe(201);
    return { bookingId: res.body.data.id as string, totalVnd: res.body.data.totalVnd as number };
  }

  async function confirm(bookingId: string, totalVnd: number): Promise<void> {
    const token = signServiceJwt({
      sub: 'payment-service',
      aud: 'core-service',
      scope: ['booking:payment-result'],
      secret: SERVICE_JWT_SECRET,
    });
    const res = await request(app)
      .post(`/internal/bookings/${bookingId}/payment-result`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        paymentId: randomUUID(),
        eventId: `evt_${hex(6)}`,
        status: 'succeeded',
        amountVnd: totalVnd,
        idempotencyKey: `pay-${hex(6)}`,
      });
    expect(res.status).toBe(200);
  }

  const detail = (bookingId: string, userId?: string) => {
    const req = request(app).get(`/api/v1/bookings/${bookingId}`);
    return userId ? req.set('Authorization', `Bearer ${signToken(userId)}`) : req;
  };

  // ---- GET /bookings/me -------------------------------------------------------------------

  describe('GET /bookings/me', () => {
    it('requires authentication', async () => {
      expect((await request(app).get('/api/v1/bookings/me')).status).toBe(401);
    });

    it('lists only the caller bookings, newest first, with display fields', async () => {
      const me = await newUser();
      const other = await newUser();
      const first = await newBooking(me);
      const second = await newBooking(me);
      await newBooking(other);
      await confirm(second.bookingId, second.totalVnd);

      const res = await request(app)
        .get('/api/v1/bookings/me')
        .set('Authorization', `Bearer ${signToken(me)}`);

      expect(res.status).toBe(200);
      expect(res.body.meta.requestId).toEqual(expect.any(String));
      const items = res.body.data as Record<string, unknown>[];
      expect(items.map((b) => b.id)).toEqual([second.bookingId, first.bookingId]);
      expect(items[0]).toMatchObject({
        status: 'confirmed',
        totalVnd: 300000,
        movie: { id: movieId, title: 'BO-04 Movie', posterUrl: null },
        cinema: { id: cinemaId, name: 'BO-04 Cinema' },
        showtime: { format: '2D' },
        ticketCount: 2,
        ticketStatuses: ['valid', 'valid'],
      });
      expect((items[0]?.seats as { label: string }[]).map((s) => s.label)).toHaveLength(2);
      expect(items[1]).toMatchObject({ status: 'pending_payment', ticketCount: 0 });
    });
  });

  // ---- GET /bookings/:bookingId -------------------------------------------------------------

  describe('GET /bookings/:bookingId', () => {
    it('rejects anonymous callers, bad uuids and strangers', async () => {
      const owner = await newUser();
      const { bookingId } = await newBooking(owner);

      expect((await detail(bookingId)).status).toBe(401);
      expect((await detail('not-a-uuid', owner)).status).toBe(400);
      const stranger = await detail(bookingId, await newUser());
      expect(stranger.status).toBe(404);
      expect(stranger.body.error.code).toBe('BOOKING_NOT_FOUND');
      expect((await detail(randomUUID(), owner)).status).toBe(404);
    });

    it('returns the full detail with QR codes only for a confirmed booking', async () => {
      const owner = await newUser();
      const { bookingId, totalVnd } = await newBooking(owner);

      const pending = await detail(bookingId, owner);
      expect(pending.status).toBe(200);
      expect(pending.body.data).toMatchObject({
        status: 'pending_payment',
        tickets: [],
        cancellable: false,
        payment: null,
        contact: { fullName: 'Nguyễn Văn A', email: 'a@cinema.local', phone: null },
        concessions: [
          { concessionId: popcornId, name: 'Popcorn', quantity: 2, unitPriceVnd: 50000 },
        ],
      });
      expect(pending.body.data.seats[0]).toMatchObject({
        seatType: 'standard',
        unitPriceVnd: 100000,
      });

      await confirm(bookingId, totalVnd);
      const confirmed = await detail(bookingId, owner);
      expect(confirmed.body.data.tickets).toHaveLength(2);
      for (const ticket of confirmed.body.data.tickets) {
        expect(ticket.status).toBe('valid');
        expect(ticket.qrCode).toEqual(expect.any(String));
        expect(ticket.seatLabel).toMatch(/^D\d+$/);
      }

      await knex('core.bookings').where({ id: bookingId }).update({ status: 'cancelled' });
      await knex('core.tickets').where({ booking_id: bookingId }).update({ status: 'cancelled' });
      const cancelled = await detail(bookingId, owner);
      expect(cancelled.body.data.tickets.map((t: { qrCode: unknown }) => t.qrCode)).toEqual([
        null,
        null,
      ]);
      expect(cancelled.body.data.cancellable).toBe(false);
    });

    it('hides the QR of a non-valid ticket', async () => {
      const owner = await newUser();
      const { bookingId, totalVnd } = await newBooking(owner);
      await confirm(bookingId, totalVnd);
      const [ticket] = await knex('core.tickets').where({ booking_id: bookingId }).limit(1);
      await knex('core.tickets').where({ id: ticket.id }).update({ status: 'used' });

      const res = await detail(bookingId, owner);
      const byId = new Map(res.body.data.tickets.map((t: { id: string }) => [t.id, t]));
      expect((byId.get(ticket.id) as { qrCode: unknown }).qrCode).toBeNull();
      expect(res.body.data.cancellable).toBe(false);
    });

    it('takes the payment from payment-service and falls back to null on failure', async () => {
      const owner = await newUser();
      const { bookingId, totalVnd } = await newBooking(owner);
      await confirm(bookingId, totalVnd);

      getPayment.mockResolvedValueOnce({
        id: 'pay-1',
        bookingId,
        provider: 'mock',
        status: 'succeeded',
        amountVnd: totalVnd,
        processedAt: '2026-12-01T10:00:00.000Z',
      });
      const ok = await detail(bookingId, owner);
      expect(ok.body.data.payment).toEqual({
        paymentId: 'pay-1',
        method: 'mock',
        status: 'succeeded',
        amountVnd: totalVnd,
        processedAt: '2026-12-01T10:00:00.000Z',
      });

      getPayment.mockRejectedValueOnce(new Error('payment-service down'));
      const failed = await detail(bookingId, owner);
      expect(failed.status).toBe(200);
      expect(failed.body.data.payment).toBeNull();
    });

    it('is cancellable only when confirmed and at least 120 minutes before the showtime', async () => {
      const owner = await newUser();
      const far = await newBooking(owner, '5 hours');
      await confirm(far.bookingId, far.totalVnd);
      expect((await detail(far.bookingId, owner)).body.data.cancellable).toBe(true);

      const near = await newBooking(owner, '90 minutes');
      await confirm(near.bookingId, near.totalVnd);
      expect((await detail(near.bookingId, owner)).body.data.cancellable).toBe(false);

      // A failed refund leaves cancellation_pending: the customer can retry even past the cutoff.
      await knex('core.bookings')
        .where({ id: near.bookingId })
        .update({ status: 'cancellation_pending' });
      expect((await detail(near.bookingId, owner)).body.data.cancellable).toBe(true);
    });
  });
});
