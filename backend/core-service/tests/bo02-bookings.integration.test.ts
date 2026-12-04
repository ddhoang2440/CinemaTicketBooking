import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';
import pg from 'pg';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import type { paymentClient } from '../src/modules/bookings/payment.client.js';
import { signServiceJwt } from '@cinema/shared-utils';

// Needs a PostgreSQL URL with CREATEDB; the suite creates and drops its own database.
const adminUrl = process.env.BO01_TEST_DATABASE_URL;

const SERVICE_JWT_SECRET = 'bo02_test_service_jwt_secret_0123456789';
const QR_TOKEN_SECRET = 'bo02_test_qr_token_secret_0123456789ab';

const coreServiceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const initSql = path.resolve(
  coreServiceDir,
  '../../infrastructure/docker/postgres/init/01-init-schemas.sql',
);

function hex(bytes = 4): string {
  return randomBytes(bytes).toString('hex');
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function urlForDatabase(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

interface Show {
  showtimeId: string;
  auditoriumId: string;
  standard: string[];
  couplePairs: [string, string][];
}

describe.skipIf(!adminUrl)('BO-02 bookings, tickets, cancellation and payment result', () => {
  const dbName = `bo02_core_${hex()}`;
  let admin: pg.Client;
  let knex: Knex;
  let app: Express;
  let closeAppDb: () => Promise<void>;
  let refund: MockInstance<typeof paymentClient.refund>;

  let movieId: string;
  let cinemaId: string;
  let seatCounter = 1;
  let popcornId: string;
  let colaId: string;
  let soldOutId: string;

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
    closeAppDb = closeDb;
    refund = vi.spyOn(paymentClient, 'refund');

    // Stand-in for TV1's auth middleware: x-test-user marks the request as a logged-in customer.
    const wrapper = express();
    wrapper.use((req, _res, next) => {
      const userId = req.header('x-test-user');
      if (userId) req.user = { id: userId, role: 'customer' };
      next();
    });
    wrapper.use(createApp());
    app = wrapper;

    const [movie] = await knex('core.movies')
      .insert({ title: 'BO-02 Movie', duration_min: 120, status: 'active' })
      .returning('id');
    movieId = movie.id as string;
    const [cinema] = await knex('core.cinemas')
      .insert({ name: 'BO-02 Cinema', address: '1 Lê Lợi', city: 'HCM', status: 'active' })
      .returning('id');
    cinemaId = cinema.id as string;

    const concessions = await knex('core.concessions')
      .insert([
        { name: 'Popcorn', unit_price_vnd: 50000, is_available: true },
        { name: 'Cola', unit_price_vnd: 30000, is_available: true },
        { name: 'Sold out', unit_price_vnd: 10000, is_available: false },
      ])
      .returning(['id', 'name']);
    popcornId = concessions.find((c) => c.name === 'Popcorn').id as string;
    colaId = concessions.find((c) => c.name === 'Cola').id as string;
    soldOutId = concessions.find((c) => c.name === 'Sold out').id as string;
  }, 60_000);

  afterEach(() => {
    refund.mockReset();
  });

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
      .insert({ email: `bo02_${hex()}@cinema.local`, password_hash: 'x', full_name: 'BO-02' })
      .returning('id');
    return u.id as string;
  }

  /** A fresh auditorium with seats and a showtime starting `startsIn` from the DB clock. */
  async function newShow(
    options: { standard?: number; couplePairs?: number; startsIn?: string; state?: string } = {},
  ): Promise<Show> {
    const { standard = 4, couplePairs = 1, startsIn = '5 hours', state = 'on_sale' } = options;
    const [aud] = await knex('core.auditoriums')
      .insert({
        cinema_id: cinemaId,
        name: `Hall ${hex()}`,
        total_seats: 20,
        supported_formats: ['2D'],
        status: 'active',
      })
      .returning('id');
    const auditoriumId = aud.id as string;

    const seat = async (type: string, pairId: string | null): Promise<string> => {
      const [row] = await knex('core.seats')
        .insert({
          auditorium_id: auditoriumId,
          row_label: 'A',
          seat_number: seatCounter++,
          seat_type: type,
          couple_pair_id: pairId,
        })
        .returning('id');
      return row.id as string;
    };

    const standardSeats: string[] = [];
    for (let i = 0; i < standard; i++) standardSeats.push(await seat('standard', null));
    const pairs: [string, string][] = [];
    for (let i = 0; i < couplePairs; i++) {
      const [pair] = await knex('core.seat_pairs')
        .insert({ auditorium_id: auditoriumId })
        .returning('id');
      pairs.push([await seat('couple', pair.id), await seat('couple', pair.id)]);
    }

    const [showtime] = await knex('core.showtimes')
      .insert({
        movie_id: movieId,
        cinema_id: cinemaId,
        auditorium_id: auditoriumId,
        starts_at: knex.raw('now() + ?::interval', [startsIn]),
        ends_at: knex.raw("now() + ?::interval + interval '2 hours'", [startsIn]),
        format: '2D',
        state,
      })
      .returning('id');
    await knex('core.ticket_prices').insert([
      { showtime_id: showtime.id, seat_type: 'standard', amount_vnd: 100000 },
      { showtime_id: showtime.id, seat_type: 'vip', amount_vnd: 150000 },
      { showtime_id: showtime.id, seat_type: 'couple', amount_vnd: 220000 },
    ]);
    return {
      showtimeId: showtime.id as string,
      auditoriumId,
      standard: standardSeats,
      couplePairs: pairs,
    };
  }

  async function newHold(
    show: Show,
    ownerRef: string,
    seatIds: string[],
    expiresIn = '5 minutes',
  ): Promise<string> {
    const [group] = await knex('core.seat_hold_groups')
      .insert({
        showtime_id: show.showtimeId,
        owner_ref: ownerRef,
        status: 'active',
        created_at: knex.raw("now() - interval '1 hour'"),
        expires_at: knex.raw('now() + ?::interval', [expiresIn]),
      })
      .returning('id');
    await knex('core.seat_holds').insert(
      seatIds.map((seatId) => ({
        hold_group_id: group.id,
        showtime_id: show.showtimeId,
        auditorium_id: show.auditoriumId,
        seat_id: seatId,
        status: 'active',
        created_at: knex.raw("now() - interval '1 hour'"),
        expires_at: knex.raw('now() + ?::interval', [expiresIn]),
      })),
    );
    return group.id as string;
  }

  const contact = { fullName: 'Nguyễn Văn A', email: 'a@cinema.local' };

  function postBooking(
    who: { session?: string; userId?: string },
    body: Record<string, unknown>,
    idempotencyKey: string | null = `idem-${hex(6)}`,
  ) {
    const req = request(app).post('/api/v1/bookings');
    if (who.session) req.set('X-Guest-Session', who.session);
    if (who.userId) req.set('x-test-user', who.userId);
    if (idempotencyKey) req.set('Idempotency-Key', idempotencyKey);
    return req.send(body);
  }

  async function guestBooking(show: Show, seatIds: string[], extra: Record<string, unknown> = {}) {
    const session = `sess-${hex(8)}`;
    const holdGroupId = await newHold(show, `guest:${sha256(session)}`, seatIds);
    const res = await postBooking({ session }, { holdGroupId, contact, ...extra });
    return { res, holdGroupId, session };
  }

  function serviceToken(scope = 'booking:payment-result', aud = 'core-service'): string {
    return signServiceJwt({
      sub: 'payment-service',
      aud,
      scope: [scope],
      secret: SERVICE_JWT_SECRET,
    });
  }

  function postPaymentResult(
    bookingId: string,
    body: Record<string, unknown>,
    token: string | null = serviceToken(),
  ) {
    const req = request(app).post(`/internal/bookings/${bookingId}/payment-result`);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send(body);
  }

  function paid(totalVnd: number, paymentId = randomUUID()) {
    return {
      paymentId,
      eventId: `evt_${hex(6)}`,
      status: 'succeeded',
      amountVnd: totalVnd,
      idempotencyKey: `pay-${hex(6)}`,
    };
  }

  /** Guest booking taken all the way to confirmed with tickets. */
  async function confirmedBooking(show: Show, seatIds: string[]) {
    const { res, session } = await guestBooking(show, seatIds);
    expect(res.status).toBe(201);
    const bookingId = res.body.data.id as string;
    const guestToken = res.body.data.guestAccessToken as string;
    const body = paid(res.body.data.totalVnd as number);
    const pay = await postPaymentResult(bookingId, body);
    expect(pay.status).toBe(200);
    return { bookingId, guestToken, session, paymentId: body.paymentId, totalVnd: body.amountVnd };
  }

  const count = async (table: string, where: Record<string, unknown>): Promise<number> =>
    Number((await knex(table).where(where).count('* as n').first())?.n);

  // ---- POST /api/v1/bookings --------------------------------------------------------------

  describe('create booking', () => {
    it('creates a pending guest booking, prices seats server-side, returns the token once', async () => {
      const show = await newShow();
      const { res, holdGroupId } = await guestBooking(show, show.standard.slice(0, 2));

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: 'pending_payment', totalVnd: 200000 });
      expect(res.body.data.bookingCode).toMatch(/^[A-Z2-9]{10}$/);
      expect(res.body.data.guestAccessToken).toEqual(expect.any(String));
      expect(res.body.meta.requestId).toEqual(expect.any(String));

      const row = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(row.guest_token_hash).toBe(sha256(res.body.data.guestAccessToken));
      expect(row.user_id).toBeNull();
      expect(row.hold_group_id).toBe(holdGroupId);
      expect(await count('core.booking_seats', { booking_id: row.id })).toBe(2);
      expect(await count('core.tickets', { booking_id: row.id })).toBe(0);
    });

    it('creates a customer booking without a guest token', async () => {
      const show = await newShow();
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, [show.standard[0] as string]);
      const res = await postBooking({ userId }, { holdGroupId, contact });

      expect(res.status).toBe(201);
      expect(res.body.data.guestAccessToken).toBeUndefined();
      const row = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(row.user_id).toBe(userId);
      expect(row.guest_token_hash).toBeNull();
    });

    it('returns the same booking with a fresh guest token on an idempotent replay', async () => {
      const show = await newShow();
      const session = `sess-${hex(8)}`;
      const holdGroupId = await newHold(
        show,
        `guest:${sha256(session)}`,
        show.standard.slice(0, 1),
      );
      const body = { holdGroupId, contact };

      const first = await postBooking({ session }, body, 'idem-replay-1');
      const second = await postBooking({ session }, body, 'idem-replay-1');

      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.data.id).toBe(first.body.data.id);
      expect(await count('core.bookings', { hold_group_id: holdGroupId })).toBe(1);
      // A guest who lost the 201 response keeps access; the first token is replaced.
      const lookup = (token: string) =>
        request(app)
          .get('/api/v1/bookings/lookup')
          .query({ code: first.body.data.bookingCode })
          .set('X-Guest-Booking-Token', token);
      expect((await lookup(second.body.data.guestAccessToken as string)).status).toBe(200);
      expect((await lookup(first.body.data.guestAccessToken as string)).status).toBe(404);
    });

    it('rejects a second booking for the same hold under a different key', async () => {
      const show = await newShow();
      const session = `sess-${hex(8)}`;
      const holdGroupId = await newHold(
        show,
        `guest:${sha256(session)}`,
        show.standard.slice(0, 1),
      );
      await postBooking({ session }, { holdGroupId, contact }, 'idem-first-key');
      const res = await postBooking({ session }, { holdGroupId, contact }, 'idem-other-key');

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('BOOKING_ALREADY_EXISTS');
    });

    it('prices concessions server-side and adds them to the total', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 2), {
        concessions: [
          { concessionId: popcornId, quantity: 2 },
          { concessionId: colaId, quantity: 1 },
        ],
      });

      // 2 seats x 100000 + 2 x 50000 + 1 x 30000
      expect(res.status).toBe(201);
      expect(res.body.data.totalVnd).toBe(330000);
      const lines = await knex('core.booking_concessions').where({ booking_id: res.body.data.id });
      expect(lines.map((l) => [l.quantity, Number(l.unit_price_vnd)]).sort()).toEqual([
        [1, 30000],
        [2, 50000],
      ]);
    });

    it('prices a couple pair per seat', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.couplePairs[0] as [string, string]);
      expect(res.status).toBe(201);
      expect(res.body.data.totalVnd).toBe(440000);
    });

    it('rejects client-supplied prices, unknown or unavailable concessions', async () => {
      const show = await newShow();
      const priced = await guestBooking(show, [show.standard[0] as string], {
        concessions: [{ concessionId: popcornId, quantity: 1, unitPriceVnd: 1 }],
      });
      expect(priced.res.status).toBe(400);
      expect(priced.res.body.error.code).toBe('VALIDATION_ERROR');

      const soldOut = await guestBooking(show, [show.standard[1] as string], {
        concessions: [{ concessionId: soldOutId, quantity: 1 }],
      });
      expect(soldOut.res.status).toBe(422);
      expect(soldOut.res.body.error.code).toBe('CONCESSION_UNAVAILABLE');

      const unknown = await guestBooking(show, [show.standard[2] as string], {
        concessions: [{ concessionId: randomUUID(), quantity: 1 }],
      });
      expect(unknown.res.status).toBe(422);
    });

    it('requires a valid Idempotency-Key', async () => {
      const show = await newShow();
      const session = `sess-${hex(8)}`;
      const holdGroupId = await newHold(
        show,
        `guest:${sha256(session)}`,
        show.standard.slice(0, 1),
      );

      const missing = await postBooking({ session }, { holdGroupId, contact }, null);
      expect(missing.status).toBe(400);
      const short = await postBooking({ session }, { holdGroupId, contact }, 'short');
      expect(short.status).toBe(400);
    });

    it('rejects 9 seats with 422', async () => {
      const show = await newShow({ standard: 9, couplePairs: 0 });
      const { res } = await guestBooking(show, show.standard);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_SEAT_COUNT');
    });

    it('accepts 8 seats', async () => {
      const show = await newShow({ standard: 8, couplePairs: 0 });
      const { res } = await guestBooking(show, show.standard);
      expect(res.status).toBe(201);
      expect(res.body.data.totalVnd).toBe(800000);
    });

    it('rejects half of a couple pair with 422', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, [(show.couplePairs[0] as [string, string])[0]]);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('COUPLE_PAIR_INCOMPLETE');
    });

    it('rejects an expired hold with 410', async () => {
      const show = await newShow();
      const session = `sess-${hex(8)}`;
      const holdGroupId = await newHold(
        show,
        `guest:${sha256(session)}`,
        show.standard.slice(0, 1),
        '-1 second',
      );
      const res = await postBooking({ session }, { holdGroupId, contact });
      expect(res.status).toBe(410);
      expect(res.body.error.code).toBe('HOLD_EXPIRED');
    });

    it("answers 404 for someone else's hold", async () => {
      const show = await newShow();
      const owner = await newUser();
      const holdGroupId = await newHold(show, `user:${owner}`, show.standard.slice(0, 1));
      const body = { holdGroupId, contact };

      const otherCustomer = await postBooking({ userId: await newUser() }, body);
      expect(otherCustomer.status).toBe(404);
      const guest = await postBooking({ session: 'someone-else' }, body);
      expect(guest.status).toBe(404);
      const anonymous = await postBooking({}, body);
      expect(anonymous.status).toBe(401);
      expect(await count('core.bookings', { hold_group_id: holdGroupId })).toBe(0);
    });

    it('rejects a showtime that is not on sale', async () => {
      const show = await newShow({ state: 'sales_paused' });
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('SHOWTIME_NOT_BOOKABLE');
    });

    it('rejects a showtime without a configured price', async () => {
      const show = await newShow();
      await knex('core.ticket_prices')
        .where({ showtime_id: show.showtimeId, seat_type: 'standard' })
        .delete();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PRICE_NOT_CONFIGURED');
    });
  });

  // ---- GET /api/v1/bookings/lookup --------------------------------------------------------

  describe('guest lookup', () => {
    it('finds a guest booking by code and token header', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: res.body.data.bookingCode })
        .set('X-Guest-Booking-Token', res.body.data.guestAccessToken);

      expect(lookup.status).toBe(200);
      expect(lookup.body.data).toMatchObject({
        id: res.body.data.id,
        bookingCode: res.body.data.bookingCode,
        status: 'pending_payment',
        totalVnd: 100000,
        tickets: [],
      });
      expect(lookup.body.data.guestAccessToken).toBeUndefined();
    });

    it('answers 404 for a wrong token, missing token and unknown code', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const code = res.body.data.bookingCode as string;
      const lookup = (query: string, token?: string) => {
        const req = request(app).get('/api/v1/bookings/lookup').query({ code: query });
        return token ? req.set('X-Guest-Booking-Token', token) : req;
      };

      const results = [
        await lookup(code, 'wrong-token'),
        await lookup(code),
        await lookup('NOSUCHCODE', res.body.data.guestAccessToken),
      ];
      for (const r of results) {
        expect(r.status).toBe(404);
        expect(r.body.error.code).toBe('BOOKING_NOT_FOUND');
      }
      expect(results[0]?.body.error).toEqual(results[2]?.body.error);
    });

    it('answers 404 for a customer booking', async () => {
      const show = await newShow();
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      const created = await postBooking({ userId }, { holdGroupId, contact });
      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: created.body.data.bookingCode })
        .set('X-Guest-Booking-Token', 'any-token');

      expect(lookup.status).toBe(404);
      expect(lookup.body.error.code).toBe('BOOKING_NOT_FOUND');
    });

    it('lists the tickets of a confirmed booking', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 2));
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: booking.booking_code })
        .set('X-Guest-Booking-Token', confirmed.guestToken);

      expect(lookup.status).toBe(200);
      expect(lookup.body.data.status).toBe('confirmed');
      expect(lookup.body.data.tickets).toHaveLength(2);
      expect(lookup.body.data.tickets[0]).toEqual({
        id: expect.any(String),
        seatId: expect.any(String),
        status: 'valid',
      });
    });
  });

  // ---- POST /internal/bookings/:id/payment-result ----------------------------------------

  describe('payment result', () => {
    it('issues no ticket and no QR before payment is confirmed', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 2));

      expect(await count('core.tickets', { booking_id: res.body.data.id })).toBe(0);
      expect(await count('core.seat_allocations', { booking_id: res.body.data.id })).toBe(0);
      const ticket = await request(app)
        .get(`/api/v1/tickets/${randomUUID()}`)
        .set('X-Guest-Booking-Token', res.body.data.guestAccessToken);
      expect(ticket.status).toBe(404);
    });

    it('confirms the booking, allocates seats and issues one ticket per seat', async () => {
      const show = await newShow();
      const seats = [show.standard[0] as string, ...(show.couplePairs[0] as [string, string])];
      const { res, holdGroupId } = await guestBooking(show, seats);
      const body = paid(res.body.data.totalVnd as number);
      const pay = await postPaymentResult(res.body.data.id, body);

      expect(pay.status).toBe(200);
      expect(pay.body.data.status).toBe('confirmed');
      const booking = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(booking.payment_id).toBe(body.paymentId);
      expect(booking.confirmed_at).not.toBeNull();
      expect(await count('core.tickets', { booking_id: booking.id })).toBe(3);
      expect(
        await count('core.seat_allocations', { booking_id: booking.id, status: 'active' }),
      ).toBe(3);
      expect((await knex('core.seat_hold_groups').where({ id: holdGroupId }).first()).status).toBe(
        'confirmed',
      );
      expect(
        await count('core.seat_holds', { hold_group_id: holdGroupId, status: 'confirmed' }),
      ).toBe(3);
    });

    it('is idempotent: a repeated success creates no second set of tickets', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 2));
      const body = paid(res.body.data.totalVnd as number);

      const first = await postPaymentResult(res.body.data.id, body);
      const second = await postPaymentResult(res.body.data.id, body);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(second.body.data.status).toBe('confirmed');
      expect(await count('core.tickets', { booking_id: res.body.data.id })).toBe(2);
      expect(await count('core.seat_allocations', { booking_id: res.body.data.id })).toBe(2);
    });

    it('rejects a different payment for an already confirmed booking', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const res = await postPaymentResult(confirmed.bookingId, paid(confirmed.totalVnd));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('BOOKING_ALREADY_PAID');
    });

    it('rejects a mismatching amount and leaves the booking pending', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 2));
      const pay = await postPaymentResult(res.body.data.id, paid(1));

      expect(pay.status).toBe(409);
      expect(pay.body.error.code).toBe('AMOUNT_MISMATCH');
      const booking = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(booking.status).toBe('pending_payment');
      expect(await count('core.tickets', { booking_id: booking.id })).toBe(0);
    });

    it('expires the booking with 409 when the hold expired before payment', async () => {
      const show = await newShow();
      const { res, holdGroupId } = await guestBooking(show, show.standard.slice(0, 2));
      await knex('core.seat_hold_groups')
        .where({ id: holdGroupId })
        .update({
          created_at: knex.raw("now() - interval '2 hours'"),
          expires_at: knex.raw("now() - interval '1 second'"),
        });

      const pay = await postPaymentResult(res.body.data.id, paid(res.body.data.totalVnd as number));

      expect(pay.status).toBe(409);
      expect(pay.body.error.code).toBe('HOLD_EXPIRED');
      const booking = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(booking.status).toBe('expired');
      expect(await count('core.tickets', { booking_id: booking.id })).toBe(0);
      expect(await count('core.seat_allocations', { booking_id: booking.id })).toBe(0);
    });

    it('marks the booking payment_failed on a failed payment', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const pay = await postPaymentResult(res.body.data.id, {
        ...paid(res.body.data.totalVnd as number),
        status: 'failed',
      });

      expect(pay.status).toBe(200);
      expect(pay.body.data.status).toBe('payment_failed');
      expect(await count('core.tickets', { booking_id: res.body.data.id })).toBe(0);
    });

    it('ignores a late failed attempt once another payment confirmed the booking', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const pay = await postPaymentResult(confirmed.bookingId, {
        ...paid(confirmed.totalVnd),
        status: 'failed',
      });

      expect(pay.status).toBe(200);
      expect(pay.body.data.status).toBe('confirmed');
      expect(
        await count('core.tickets', { booking_id: confirmed.bookingId, status: 'valid' }),
      ).toBe(1);
    });

    it('requires a valid service JWT with the booking:payment-result scope', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const id = res.body.data.id as string;
      const body = paid(res.body.data.totalVnd as number);

      expect((await postPaymentResult(id, body, null)).status).toBe(401);
      expect((await postPaymentResult(id, body, 'not.a.jwt')).status).toBe(401);
      expect(
        (
          await postPaymentResult(
            id,
            body,
            serviceToken('booking:payment-result', 'payment-service'),
          )
        ).status,
      ).toBe(401);
      expect((await postPaymentResult(id, body, serviceToken('notifications:send'))).status).toBe(
        403,
      );
      expect(await count('core.tickets', { booking_id: id })).toBe(0);
    });

    it('answers 404 for an unknown booking and 400 for an invalid body', async () => {
      expect((await postPaymentResult(randomUUID(), paid(1))).status).toBe(404);
      const bad = await postPaymentResult(randomUUID(), { status: 'succeeded' });
      expect(bad.status).toBe(400);
    });
  });

  // ---- GET /api/v1/tickets/:ticketId ------------------------------------------------------

  describe('ticket', () => {
    it('returns the re-derived QR code to the guest token holder and stores only its hash', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const row = await knex('core.tickets').where({ booking_id: confirmed.bookingId }).first();

      const res = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('X-Guest-Booking-Token', confirmed.guestToken);

      const expectedQr = createHmac('sha256', QR_TOKEN_SECRET).update(row.id).digest('base64url');
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        id: row.id,
        bookingId: confirmed.bookingId,
        showtimeId: show.showtimeId,
        seatId: row.seat_id,
        status: 'valid',
        qrCode: expectedQr,
      });
      expect(row.qr_token_hash).toBe(sha256(expectedQr));
      expect(row.qr_token_hash).not.toBe(expectedQr);
    });

    it('returns the ticket to the owning customer only', async () => {
      const show = await newShow();
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      const created = await postBooking({ userId }, { holdGroupId, contact });
      await postPaymentResult(created.body.data.id, paid(created.body.data.totalVnd as number));
      const row = await knex('core.tickets').where({ booking_id: created.body.data.id }).first();

      const own = await request(app).get(`/api/v1/tickets/${row.id}`).set('x-test-user', userId);
      expect(own.status).toBe(200);
      const other = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('x-test-user', await newUser());
      expect(other.status).toBe(404);
    });

    it('answers 404 for a missing or wrong guest token', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const row = await knex('core.tickets').where({ booking_id: confirmed.bookingId }).first();

      expect((await request(app).get(`/api/v1/tickets/${row.id}`)).status).toBe(404);
      expect(
        (await request(app).get(`/api/v1/tickets/${row.id}`).set('X-Guest-Booking-Token', 'nope'))
          .status,
      ).toBe(404);
    });

    it('answers 404 once the booking is no longer confirmed', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const row = await knex('core.tickets').where({ booking_id: confirmed.bookingId }).first();
      await knex('core.bookings')
        .where({ id: confirmed.bookingId })
        .update({ status: 'cancelled', cancelled_at: knex.fn.now() });

      const res = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('X-Guest-Booking-Token', confirmed.guestToken);
      expect(res.status).toBe(404);
    });
  });

  // ---- POST /api/v1/bookings/:id/cancel ---------------------------------------------------

  describe('cancel', () => {
    const cancel = (bookingId: string, token?: string) => {
      const req = request(app).post(`/api/v1/bookings/${bookingId}/cancel`);
      return token ? req.set('X-Guest-Booking-Token', token) : req;
    };

    it('refuses 119 minutes 59 seconds before the showtime and does not refund', async () => {
      const show = await newShow({ startsIn: '119 minutes 59 seconds' });
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const res = await cancel(confirmed.bookingId, confirmed.guestToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CANCELLATION_CUTOFF');
      expect(refund).not.toHaveBeenCalled();
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('confirmed');
    });

    it('cancels at the 120 minute cutoff: refunds once and releases seats and tickets', async () => {
      const show = await newShow({ startsIn: '120 minutes 10 seconds' });
      const seats = [show.standard[0] as string, ...(show.couplePairs[0] as [string, string])];
      const confirmed = await confirmedBooking(show, seats);
      refund.mockResolvedValue(undefined);

      const res = await cancel(confirmed.bookingId, confirmed.guestToken);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');
      expect(refund).toHaveBeenCalledTimes(1);
      expect(refund).toHaveBeenCalledWith(confirmed.paymentId, {
        bookingId: confirmed.bookingId,
        amountVnd: confirmed.totalVnd,
        reason: 'customer_cancelled',
        idempotencyKey: `cancel-${confirmed.bookingId}`,
      });
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('cancelled');
      expect(booking.cancelled_at).not.toBeNull();
      const allocations = await knex('core.seat_allocations').where({
        booking_id: confirmed.bookingId,
      });
      expect(allocations).toHaveLength(3);
      for (const a of allocations) {
        expect(a.status).toBe('cancelled');
        expect(a.cancelled_at).not.toBeNull();
      }
      const coupleSeats = show.couplePairs[0] as [string, string];
      expect(
        allocations.filter((a) => coupleSeats.includes(a.seat_id as string)).map((a) => a.status),
      ).toEqual(['cancelled', 'cancelled']);
      const tickets = await knex('core.tickets').where({ booking_id: confirmed.bookingId });
      expect(tickets.map((t) => t.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
      expect(
        await count('core.seat_allocations', { showtime_id: show.showtimeId, status: 'active' }),
      ).toBe(0);
    });

    it('lets the owning customer cancel', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      const created = await postBooking({ userId }, { holdGroupId, contact });
      await postPaymentResult(created.body.data.id, paid(created.body.data.totalVnd as number));
      refund.mockResolvedValue(undefined);

      const stranger = await request(app)
        .post(`/api/v1/bookings/${created.body.data.id}/cancel`)
        .set('x-test-user', await newUser());
      expect(stranger.status).toBe(404);
      const own = await request(app)
        .post(`/api/v1/bookings/${created.body.data.id}/cancel`)
        .set('x-test-user', userId);
      expect(own.status).toBe(200);
      expect(own.body.data.status).toBe('cancelled');
    });

    it('refuses once a ticket was used', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 2));
      await knex('core.tickets')
        .where({ booking_id: confirmed.bookingId })
        .first()
        .then((t) => knex('core.tickets').where({ id: t.id }).update({ status: 'used' }));

      const res = await cancel(confirmed.bookingId, confirmed.guestToken);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ALREADY_CHECKED_IN');
      expect(refund).not.toHaveBeenCalled();
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('confirmed');
    });

    it('answers 502 on refund failure, stays cancellation_pending and can be retried', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      refund.mockRejectedValueOnce(new Error('payment-service down'));

      const failed = await cancel(confirmed.bookingId, confirmed.guestToken);

      expect(failed.status).toBe(502);
      expect(failed.body.error.code).toBe('REFUND_FAILED');
      const pending = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(pending.status).toBe('cancellation_pending');
      // Tickets are voided before the refund call, so a check-in cannot race the cancel (CT-20).
      expect(
        await count('core.tickets', { booking_id: confirmed.bookingId, status: 'cancelled' }),
      ).toBe(1);
      expect(
        await count('core.seat_allocations', { booking_id: confirmed.bookingId, status: 'active' }),
      ).toBe(1);

      // The retry is honoured even after the cutoff: the request itself was made in time.
      await knex('core.showtimes')
        .where({ id: show.showtimeId })
        .update({ starts_at: knex.raw("now() + interval '30 minutes'") });
      refund.mockResolvedValueOnce(undefined);
      const retry = await cancel(confirmed.bookingId, confirmed.guestToken);
      expect(retry.status).toBe(200);
      expect(retry.body.data.status).toBe('cancelled');
      expect(refund).toHaveBeenCalledTimes(2);
    });

    it('answers 404 for a wrong or missing guest token and does not refund', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));

      expect((await cancel(confirmed.bookingId, 'wrong-token')).status).toBe(404);
      expect((await cancel(confirmed.bookingId)).status).toBe(404);
      expect(refund).not.toHaveBeenCalled();
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('confirmed');
    });

    it('refuses a booking that is not confirmed', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const cancelled = await cancel(res.body.data.id, res.body.data.guestAccessToken);
      expect(cancelled.status).toBe(409);
      expect(cancelled.body.error.code).toBe('BOOKING_NOT_CANCELLABLE');
    });
  });

  // ---- GET /api/v1/concessions ------------------------------------------------------------

  describe('concessions', () => {
    it('lists only available concessions with integer VND prices', async () => {
      const res = await request(app).get('/api/v1/concessions');

      expect(res.status).toBe(200);
      const names = (res.body.data as { name: string }[]).map((c) => c.name);
      expect(names).toEqual(expect.arrayContaining(['Popcorn', 'Cola']));
      expect(names).not.toContain('Sold out');
      expect(res.body.data.find((c: { name: string }) => c.name === 'Popcorn')).toEqual({
        id: popcornId,
        name: 'Popcorn',
        unitPriceVnd: 50000,
        isAvailable: true,
      });
    });
  });
});
