import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Express } from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * BO-05: booking → payment → ticket → cancel/refund across the real core-service and
 * payment-service (both apps in-process on one fresh database, talking over real HTTP).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

// Needs a PostgreSQL URL with CREATEDB; the suite creates and drops its own database.
const adminUrl = process.env.BO01_TEST_DATABASE_URL;

const JWT_SECRET = 'bo05_test_customer_jwt_secret_0123456789';
const SERVICE_JWT_SECRET = 'bo05_test_service_jwt_secret_0123456789';
const QR_TOKEN_SECRET = 'bo05_test_qr_token_secret_0123456789ab';
const WEBHOOK_SECRET = 'bo05_test_webhook_secret_0123456789abc';
const SEAT_PRICE = 95_000;

const coreServiceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const paymentServiceDir = path.resolve(coreServiceDir, '../payment-service');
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

function migrator(dbUrl: string, serviceDir: string, schema: string): Knex {
  return knexFactory({
    client: 'pg',
    connection: dbUrl,
    searchPath: [schema, 'public'],
    pool: { min: 1, max: 5 },
    migrations: {
      directory: path.join(serviceDir, 'db', 'migrations'),
      schemaName: schema,
      tableName: 'knex_migrations',
      extension: 'ts',
      loadExtensions: ['.ts'],
    },
  });
}

/** Listens on a free port before the apps load, because each service reads its peer URL at import. */
async function listen(): Promise<{ server: Server; url: string }> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

interface AppModule {
  createApp: () => Express;
}
interface DbModule {
  closeDb: () => Promise<void>;
}

describe.skipIf(!adminUrl)('BO-05 booking, payment and refund across services', () => {
  const dbName = `bo05_${hex()}`;
  let admin: pg.Client;
  let knex: Knex;
  let core: { server: Server; url: string };
  let payment: { server: Server; url: string };
  let closeDbs: Array<() => Promise<void>> = [];
  let signToken: (userId: string) => string;
  /** Simulates an outage: payment-service answers 503 to every request while true. */
  let paymentDown = false;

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

    knex = migrator(dbUrl, coreServiceDir, 'core');
    await knex.migrate.latest();
    const paymentMigrator = migrator(dbUrl, paymentServiceDir, 'payment');
    try {
      await paymentMigrator.migrate.latest();
    } finally {
      await paymentMigrator.destroy();
    }

    core = await listen();
    payment = await listen();
    // Both services parse env at import time, so configure it before loading them.
    Object.assign(process.env, {
      DATABASE_URL: dbUrl,
      JWT_SECRET,
      SERVICE_JWT_SECRET,
      QR_TOKEN_SECRET,
      PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
      CORE_SERVICE_URL: core.url,
      PAYMENT_SERVICE_URL: payment.url,
      // Explicit, so a developer's local .env (loaded by dotenv) cannot point a service elsewhere.
      SERVICE_NAME: 'core-service',
      DB_SCHEMA: 'core',
    });

    const coreApp = await import('../src/app.js');
    const coreDb = await import('../src/config/database.js');
    const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
    // Core has parsed its env by now; payment-service gets its own schema and name.
    Object.assign(process.env, { SERVICE_NAME: 'payment-service', DB_SCHEMA: 'payment' });
    // payment-service lives outside this tsconfig's rootDir: load it by URL.
    const load = <T>(file: string) =>
      import(pathToFileURL(path.join(paymentServiceDir, 'src', file)).href) as Promise<T>;
    const paymentApp = await load<AppModule>('app.ts');
    const paymentDb = await load<DbModule>('config/database.ts');

    closeDbs = [coreDb.closeDb, paymentDb.closeDb];
    signToken = (userId) => signAccessToken({ userId, role: 'customer' });
    core.server.on('request', coreApp.createApp());
    const paymentHandler = paymentApp.createApp();
    payment.server.on('request', (req, res) => {
      if (!paymentDown) return paymentHandler(req, res);
      res.writeHead(503).end();
    });

    [{ id: movieId }] = await knex('core.movies')
      .insert({ title: 'BO-05 Movie', duration_min: 120, status: 'active' })
      .returning('id');
    [{ id: cinemaId }] = await knex('core.cinemas')
      .insert({ name: 'BO-05 Cinema', address: '1 Lê Lợi', city: 'HCM', status: 'active' })
      .returning('id');
    [{ id: popcornId }] = await knex('core.concessions')
      .insert({ name: 'Popcorn', unit_price_vnd: 50_000, is_available: true })
      .returning('id');
  }, 120_000);

  afterAll(async () => {
    await Promise.all([core, payment].map((s) => s && new Promise((r) => s.server.close(r))));
    for (const close of closeDbs) await close();
    await knex?.destroy();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await admin.end();
    }
  }, 30_000);

  // ---- fixtures and API steps ----------------------------------------------------------

  async function newMember(): Promise<{ id: string; auth: string }> {
    const [user] = await knex('core.users')
      .insert({
        email: `bo05_${hex()}@cinema.local`,
        password_hash: 'x',
        full_name: 'BO-05',
        status: 'active',
        is_verified: true,
      })
      .returning('id');
    return { id: user.id as string, auth: `Bearer ${signToken(user.id as string)}` };
  }

  /** On-sale showtime with two standard seats, one day ahead (well before the 120 min cutoff). */
  async function newShowtime(): Promise<{ id: string; seatIds: string[] }> {
    const [aud] = await knex('core.auditoriums')
      .insert({
        cinema_id: cinemaId,
        name: `Hall ${hex()}`,
        total_seats: 2,
        supported_formats: ['2D'],
        status: 'active',
      })
      .returning('id');
    const seats = await knex('core.seats')
      .insert(
        [0, 1].map(() => ({
          auditorium_id: aud.id,
          row_label: 'D',
          seat_number: seatCounter++,
          seat_type: 'standard',
        })),
      )
      .returning('id');
    const [showtime] = await knex('core.showtimes')
      .insert({
        movie_id: movieId,
        cinema_id: cinemaId,
        auditorium_id: aud.id,
        starts_at: knex.raw(`now() + interval '1 day'`),
        ends_at: knex.raw(`now() + interval '1 day 2 hours'`),
        format: '2D',
        state: 'on_sale',
      })
      .returning('id');
    await knex('core.ticket_prices').insert({
      showtime_id: showtime.id,
      seat_type: 'standard',
      amount_vnd: SEAT_PRICE,
    });
    return { id: showtime.id as string, seatIds: seats.map((s) => s.id as string) };
  }

  const holdSeats = (auth: string, showtime: { id: string; seatIds: string[] }) =>
    request(core.url)
      .post('/api/v1/seat-holds')
      .set('Authorization', auth)
      .set('Idempotency-Key', `hold-${hex(6)}`)
      .send({ showtimeId: showtime.id, seatIds: showtime.seatIds });

  /** Hold → booking (with one popcorn) → payment intent, all through the public APIs. */
  async function bookAndStartPayment() {
    const member = await newMember();
    const showtime = await newShowtime();
    const hold = await holdSeats(member.auth, showtime);
    expect(hold.status).toBe(201);

    const booking = await request(core.url)
      .post('/api/v1/bookings')
      .set('Authorization', member.auth)
      .set('Idempotency-Key', `book-${hex(6)}`)
      .send({
        holdGroupId: hold.body.data.id,
        contact: { fullName: 'Nguyễn Văn A', email: 'a@cinema.local' },
        concessions: [{ concessionId: popcornId, quantity: 1 }],
      });
    expect(booking.status).toBe(201);
    expect(booking.body.data.totalVnd).toBe(2 * SEAT_PRICE + 50_000);

    const pay = await request(payment.url)
      .post('/api/v1/payments')
      .set('Authorization', member.auth)
      .set('Idempotency-Key', `pay-${hex(6)}`)
      .send({ bookingId: booking.body.data.id, method: 'mock' });
    expect(pay.status).toBe(201);
    expect(pay.body.data.amountVnd).toBe(booking.body.data.totalVnd);

    return {
      member,
      showtime,
      holdId: hold.body.data.id as string,
      bookingId: booking.body.data.id as string,
      paymentId: pay.body.data.paymentId as string,
      totalVnd: booking.body.data.totalVnd as number,
    };
  }

  /** What the payment provider sends: a signed event, optionally re-sent with the same id. */
  function webhook(paymentId: string, status: 'succeeded' | 'failed', eventId = `evt_${hex(6)}`) {
    const rawBody = JSON.stringify({ eventId, paymentId, status });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', WEBHOOK_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');
    return request(payment.url)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', timestamp)
      .set('X-Payment-Signature', signature)
      .send(rawBody);
  }

  const cancel = (bookingId: string, auth: string) =>
    request(core.url).post(`/api/v1/bookings/${bookingId}/cancel`).set('Authorization', auth);

  /** Money and seat state of one booking, read straight from both schemas. */
  async function snapshot(bookingId: string) {
    const booking = await knex('core.bookings').where({ id: bookingId }).first();
    const count = async (table: string, where: Record<string, unknown>) =>
      Number((await knex(table).where(where).count('* as n').first())?.n);
    return {
      bookingStatus: booking.status as string,
      activeSeats: await count('core.seat_allocations', {
        booking_id: bookingId,
        status: 'active',
      }),
      validTickets: await count('core.tickets', { booking_id: bookingId, status: 'valid' }),
      cancelledTickets: await count('core.tickets', { booking_id: bookingId, status: 'cancelled' }),
      payments: (
        await knex('payment.payments').where({ booking_id: bookingId }).select('status')
      ).map((p) => p.status as string),
      refunds: (
        await knex('payment.refunds')
          .where({ booking_id: bookingId })
          .select('reason', 'status', 'amount_vnd')
      ).map((r) => ({ reason: r.reason, status: r.status, amountVnd: Number(r.amount_vnd) })),
    };
  }

  // ---- scenarios --------------------------------------------------------------------------

  it('hold → book → pay → QR tickets; the same webhook sent 5 times at once is processed once (CT-07)', async () => {
    const flow = await bookAndStartPayment();
    const eventId = `evt_${hex(6)}`;

    // The provider may deliver one event several times before any copy has been processed.
    const deliveries = await Promise.all(
      [1, 2, 3, 4, 5].map(() => webhook(flow.paymentId, 'succeeded', eventId)),
    );
    for (const delivery of deliveries) expect(delivery.status).toBe(200);
    const processed = deliveries.filter((d) => d.body.data.duplicate === false);
    expect(processed).toHaveLength(1);
    expect(processed[0]?.body.data.bookingStatus).toBe('confirmed');

    expect(await snapshot(flow.bookingId)).toEqual({
      bookingStatus: 'confirmed',
      activeSeats: 2,
      validTickets: 2,
      cancelledTickets: 0,
      payments: ['succeeded'],
      refunds: [],
    });
    const events = await knex('payment.payment_events').where({ provider_event_id: eventId });
    expect(events).toHaveLength(1);

    const detail = await request(core.url)
      .get(`/api/v1/bookings/${flow.bookingId}`)
      .set('Authorization', flow.member.auth);
    expect(detail.status).toBe(200);
    expect(detail.body.data.payment).toMatchObject({
      status: 'succeeded',
      amountVnd: flow.totalVnd,
    });
    // The QR shown to the customer is the one check-in will accept (only its hash is stored).
    const stored = await knex('core.tickets').where({ booking_id: flow.bookingId });
    const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
    expect(detail.body.data.tickets).toHaveLength(2);
    for (const ticket of detail.body.data.tickets) {
      expect(ticket.status).toBe('valid');
      expect(stored.find((row) => row.id === ticket.id)?.qr_token_hash).toBe(sha256(ticket.qrCode));
    }
  });

  it('a failed payment issues no tickets and allocates no seats', async () => {
    const flow = await bookAndStartPayment();

    const res = await webhook(flow.paymentId, 'failed');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      paymentStatus: 'failed',
      bookingStatus: 'payment_failed',
    });
    expect(await snapshot(flow.bookingId)).toEqual({
      bookingStatus: 'payment_failed',
      activeSeats: 0,
      validTickets: 0,
      cancelledTickets: 0,
      payments: ['failed'],
      refunds: [],
    });
  });

  it('a payment that arrives after the hold expired is refunded and the seats stay free (CT-08)', async () => {
    const flow = await bookAndStartPayment();
    // Age the hold past its 300 s TTL (created_at moves too: the DB requires expires > created).
    const expired = {
      created_at: knex.raw(`now() - interval '6 minutes'`),
      expires_at: knex.raw(`now() - interval '1 minute'`),
    };
    await knex('core.seat_hold_groups').where({ id: flow.holdId }).update(expired);
    await knex('core.seat_holds').where({ hold_group_id: flow.holdId }).update(expired);

    const res = await webhook(flow.paymentId, 'succeeded');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      paymentStatus: 'refunded',
      bookingStatus: 'refund_pending',
    });
    expect(await snapshot(flow.bookingId)).toEqual({
      bookingStatus: 'expired',
      activeSeats: 0,
      validTickets: 0,
      cancelledTickets: 0,
      payments: ['refunded'],
      refunds: [
        { reason: 'hold_expired_compensation', status: 'refunded', amountVnd: flow.totalVnd },
      ],
    });

    // No double sale: another member can now hold exactly the same seats.
    const other = await newMember();
    expect((await holdSeats(other.auth, flow.showtime)).status).toBe(201);
  });

  it('cancelling refunds the full amount and frees the seats, even after a payment-service outage (CT-10)', async () => {
    const flow = await bookAndStartPayment();
    expect((await webhook(flow.paymentId, 'succeeded')).status).toBe(200);

    paymentDown = true;
    let failed;
    try {
      failed = await cancel(flow.bookingId, flow.member.auth);
    } finally {
      paymentDown = false;
    }
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('REFUND_FAILED');
    // Tickets are already void so nobody can check in, but the money has not moved yet.
    expect(await snapshot(flow.bookingId)).toEqual({
      bookingStatus: 'cancellation_pending',
      activeSeats: 2,
      validTickets: 0,
      cancelledTickets: 2,
      payments: ['succeeded'],
      refunds: [],
    });

    const retry = await cancel(flow.bookingId, flow.member.auth);
    expect(retry.status).toBe(200);
    const again = await cancel(flow.bookingId, flow.member.auth);
    expect(again.status).toBe(409);

    expect(await snapshot(flow.bookingId)).toEqual({
      bookingStatus: 'cancelled',
      activeSeats: 0,
      validTickets: 0,
      cancelledTickets: 2,
      payments: ['refunded'],
      refunds: [{ reason: 'customer_cancelled', status: 'refunded', amountVnd: flow.totalVnd }],
    });
    // The released seats can be sold again.
    expect((await holdSeats((await newMember()).auth, flow.showtime)).status).toBe(201);
  });

  it('rejects guests: booking and payment are member-only (D-08 revised)', async () => {
    const book = await request(core.url)
      .post('/api/v1/bookings')
      .set('Idempotency-Key', `book-${hex(6)}`)
      .send({ holdGroupId: randomUUID(), contact: { fullName: 'Guest', email: 'g@cinema.local' } });
    expect(book.status).toBe(401);

    const pay = await request(payment.url)
      .post('/api/v1/payments')
      .set('Idempotency-Key', `pay-${hex(6)}`)
      .send({ bookingId: randomUUID(), method: 'mock' });
    expect(pay.status).toBe(401);
  });
});
