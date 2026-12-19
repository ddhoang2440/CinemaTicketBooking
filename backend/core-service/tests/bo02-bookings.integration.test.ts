import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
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

    app = createApp();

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
      .insert({
        email: `bo02_${hex()}@cinema.local`,
        password_hash: 'x',
        full_name: 'BO-02',
        status: 'active',
        is_verified: true,
      })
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

  async function postBooking(
    who: { session?: string; userId?: string },
    body: Record<string, unknown>,
    idempotencyKey: string | null = `idem-${hex(6)}`,
  ) {
    const req = request(app).post('/api/v1/bookings');
    if (who.session) req.set('X-Guest-Session', who.session);
    if (who.userId) {
      const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
      req.set('Authorization', `Bearer ${signAccessToken({ userId: who.userId, role: 'customer' })}`);
    }
    if (idempotencyKey) req.set('Idempotency-Key', idempotencyKey);
    return req.send(body);
  }

  async function guestBooking(show: Show, seatIds: string[], extra: Record<string, unknown> = {}) {
    const userId = await newUser();
    const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
    const token = signAccessToken({ userId, role: 'customer' });
    const holdGroupId = await newHold(show, `user:${userId}`, seatIds);
    const res = await postBooking({ userId }, { holdGroupId, contact, ...extra });
    return { res, holdGroupId, userId, token };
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

  /** Member booking taken all the way to confirmed with tickets. */
  async function confirmedBooking(show: Show, seatIds: string[]) {
    const { res, userId, token } = await guestBooking(show, seatIds);
    expect(res.status).toBe(201);
    const bookingId = res.body.data.id as string;
    const body = paid(res.body.data.totalVnd as number);
    const pay = await postPaymentResult(bookingId, body);
    expect(pay.status).toBe(200);
    return { bookingId, userId, token, guestToken: token, paymentId: body.paymentId, totalVnd: body.amountVnd };
  }

  const count = async (table: string, where: Record<string, unknown>): Promise<number> =>
    Number((await knex(table).where(where).count('* as n').first())?.n);

  // ---- POST /api/v1/bookings --------------------------------------------------------------

  describe('create booking', () => {
    it('creates a pending member booking, prices seats server-side, and rejects guest sessions', async () => {
      const show = await newShow();
      const guestSession = `sess-${hex(8)}`;
      const guestHoldId = await newHold(show, `guest:${sha256(guestSession)}`, show.standard.slice(0, 1));
      const rejectedGuest = await postBooking({ session: guestSession }, { holdGroupId: guestHoldId, contact });
      expect(rejectedGuest.status).toBe(401);

      const { res, holdGroupId, userId } = await guestBooking(show, show.standard.slice(1, 3));

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: 'pending_payment', totalVnd: 200000 });
      expect(res.body.data.bookingCode).toMatch(/^[A-Z2-9]{10}$/);
      expect(res.body.data.guestAccessToken).toBeUndefined();
      expect(res.body.meta.requestId).toEqual(expect.any(String));

      const row = await knex('core.bookings').where({ id: res.body.data.id }).first();
      expect(row.guest_token_hash).toBeNull();
      expect(row.user_id).toBe(userId);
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

    it('returns the same booking on an idempotent replay for the authenticated member', async () => {
      const show = await newShow();
      const userId = await newUser();
      const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
      const token = signAccessToken({ userId, role: 'customer' });
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      const body = { holdGroupId, contact };

      const first = await postBooking({ userId }, body, 'idem-replay-1');
      const second = await postBooking({ userId }, body, 'idem-replay-1');

      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.data.id).toBe(first.body.data.id);
      expect(await count('core.bookings', { hold_group_id: holdGroupId })).toBe(1);

      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: first.body.data.bookingCode })
        .set('Authorization', `Bearer ${token}`);
      expect(lookup.status).toBe(200);
    });

    it('rejects a second booking for the same hold under a different key', async () => {
      const show = await newShow();
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      await postBooking({ userId }, { holdGroupId, contact }, 'idem-first-key');
      const res = await postBooking({ userId }, { holdGroupId, contact }, 'idem-other-key');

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
      const userId = await newUser();
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));

      const missing = await postBooking({ userId }, { holdGroupId, contact }, null);
      expect(missing.status).toBe(400);
      const short = await postBooking({ userId }, { holdGroupId, contact }, 'short');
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
      const userId = await newUser();
      const holdGroupId = await newHold(
        show,
        `user:${userId}`,
        show.standard.slice(0, 1),
        '-1 second',
      );
      const res = await postBooking({ userId }, { holdGroupId, contact });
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
      expect(guest.status).toBe(401);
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
    it('finds an owned booking by code for the authenticated member', async () => {
      const show = await newShow();
      const { res, token } = await guestBooking(show, show.standard.slice(0, 1));
      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: res.body.data.bookingCode })
        .set('Authorization', `Bearer ${token}`);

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

    it('rejects anonymous or guest-token lookup with 401 and returns 404 for another user or unknown code', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const code = res.body.data.bookingCode as string;

      expect((await request(app).get('/api/v1/bookings/lookup').query({ code })).status).toBe(401);
      expect(
        (
          await request(app)
            .get('/api/v1/bookings/lookup')
            .query({ code })
            .set('X-Guest-Booking-Token', 'any-token')
        ).status,
      ).toBe(401);

      const otherUser = await newUser();
      const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
      const otherToken = signAccessToken({ userId: otherUser, role: 'customer' });

      const otherLookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code })
        .set('Authorization', `Bearer ${otherToken}`);
      const unknownLookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: 'NOSUCHCODE' })
        .set('Authorization', `Bearer ${otherToken}`);
      expect(otherLookup.status).toBe(404);
      expect(unknownLookup.status).toBe(404);
      expect(otherLookup.body.error).toEqual(unknownLookup.body.error);
    });

    it('lists the tickets of a confirmed booking', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 2));
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      const lookup = await request(app)
        .get('/api/v1/bookings/lookup')
        .query({ code: booking.booking_code })
        .set('Authorization', `Bearer ${confirmed.token}`);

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
      const { res, token } = await guestBooking(show, show.standard.slice(0, 2));

      expect(await count('core.tickets', { booking_id: res.body.data.id })).toBe(0);
      expect(await count('core.seat_allocations', { booking_id: res.body.data.id })).toBe(0);
      const ticket = await request(app)
        .get(`/api/v1/tickets/${randomUUID()}`)
        .set('Authorization', `Bearer ${token}`);
      expect(ticket.status).toBe(404);
    });

    it('confirms the booking, allocates seats and issues one ticket per seat', async () => {
      const show = await newShow();
      const seats = [show.standard[0] as string, ...(show.couplePairs[0] as [string, string])];
      const { res, holdGroupId } = await guestBooking(show, seats);
      const body = paid(res.body.data.totalVnd as number);
      const pay = await postPaymentResult(res.body.data.id, body);

      expect(pay.status).toBe(200);
      expect(pay.body.data.bookingStatus).toBe('confirmed');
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
      expect(second.body.data.bookingStatus).toBe('confirmed');
      expect(await count('core.tickets', { booking_id: res.body.data.id })).toBe(2);
      expect(await count('core.seat_allocations', { booking_id: res.body.data.id })).toBe(2);
    });

    it('answers refund_pending for a different payment on an already confirmed booking', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const res = await postPaymentResult(confirmed.bookingId, paid(confirmed.totalVnd));
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ bookingId: confirmed.bookingId, bookingStatus: 'refund_pending' });
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('confirmed');
      expect(booking.payment_id).toBe(confirmed.paymentId);
      expect(await count('core.tickets', { booking_id: confirmed.bookingId })).toBe(1);
    });

    it('answers refund_pending for a success on a booking that is no longer pending', async () => {
      const show = await newShow();
      const { res } = await guestBooking(show, show.standard.slice(0, 1));
      const id = res.body.data.id as string;
      await postPaymentResult(id, { ...paid(res.body.data.totalVnd as number), status: 'failed' });

      const late = await postPaymentResult(id, paid(res.body.data.totalVnd as number));

      expect(late.status).toBe(200);
      expect(late.body.data.bookingStatus).toBe('refund_pending');
      expect((await knex('core.bookings').where({ id }).first()).status).toBe('payment_failed');
      expect(await count('core.tickets', { booking_id: id })).toBe(0);
      expect(await count('core.seat_allocations', { booking_id: id })).toBe(0);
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

    it('expires the booking and answers refund_pending when the hold expired before payment', async () => {
      const show = await newShow();
      const { res, holdGroupId } = await guestBooking(show, show.standard.slice(0, 2));
      await knex('core.seat_hold_groups')
        .where({ id: holdGroupId })
        .update({
          created_at: knex.raw("now() - interval '2 hours'"),
          expires_at: knex.raw("now() - interval '1 second'"),
        });

      const pay = await postPaymentResult(res.body.data.id, paid(res.body.data.totalVnd as number));

      expect(pay.status).toBe(200);
      expect(pay.body.data.bookingStatus).toBe('refund_pending');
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
      expect(pay.body.data.bookingStatus).toBe('payment_failed');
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
      expect(pay.body.data.bookingStatus).toBe('confirmed');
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

  // ---- GET /internal/bookings/:id --------------------------------------------------------

  describe('internal booking read', () => {
    const getInternal = (id: string, token: string | null = serviceToken('booking:read')) => {
      const req = request(app).get(`/internal/bookings/${id}`);
      if (token) req.set('Authorization', `Bearer ${token}`);
      return req;
    };

    it('returns owner, status, total and expiry to payment-service', async () => {
      const show = await newShow();
      const { res, userId } = await guestBooking(show, show.standard.slice(0, 2));
      const out = await getInternal(res.body.data.id);

      expect(out.status).toBe(200);
      expect(out.body.data).toEqual({
        id: res.body.data.id,
        bookingCode: res.body.data.bookingCode,
        userId,
        status: 'pending_payment',
        totalVnd: 200000,
        expiresAt: res.body.data.expiresAt,
      });
    });

    it('requires the booking:read scope and answers 404 for an unknown booking', async () => {
      expect((await getInternal(randomUUID(), null)).status).toBe(401);
      expect((await getInternal(randomUUID(), serviceToken('booking:payment-result'))).status).toBe(
        403,
      );
      const missing = await getInternal(randomUUID());
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('BOOKING_NOT_FOUND');
    });
  });

  // ---- GET /api/v1/tickets/:ticketId ------------------------------------------------------

  describe('ticket', () => {
    it('returns the re-derived QR code to the authenticated member owner and stores only its hash', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const row = await knex('core.tickets').where({ booking_id: confirmed.bookingId }).first();

      const res = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('Authorization', `Bearer ${confirmed.token}`);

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
      const otherUserId = await newUser();
      const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
      const holdGroupId = await newHold(show, `user:${userId}`, show.standard.slice(0, 1));
      const created = await postBooking({ userId }, { holdGroupId, contact });
      await postPaymentResult(created.body.data.id, paid(created.body.data.totalVnd as number));
      const row = await knex('core.tickets').where({ booking_id: created.body.data.id }).first();

      const own = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('Authorization', `Bearer ${signAccessToken({ userId, role: 'customer' })}`);
      expect(own.status).toBe(200);
      const other = await request(app)
        .get(`/api/v1/tickets/${row.id}`)
        .set('Authorization', `Bearer ${signAccessToken({ userId: otherUserId, role: 'customer' })}`);
      expect(other.status).toBe(404);
    });

    it('answers 401 for anonymous or guest-token ticket requests', async () => {
      const show = await newShow();
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));
      const row = await knex('core.tickets').where({ booking_id: confirmed.bookingId }).first();

      expect((await request(app).get(`/api/v1/tickets/${row.id}`)).status).toBe(401);
      expect(
        (await request(app).get(`/api/v1/tickets/${row.id}`).set('X-Guest-Booking-Token', 'nope'))
          .status,
      ).toBe(401);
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
        .set('Authorization', `Bearer ${confirmed.token}`);
      expect(res.status).toBe(404);
    });
  });

  // ---- POST /api/v1/bookings/:id/cancel ---------------------------------------------------

  describe('cancel', () => {
    const cancel = (bookingId: string, token?: string) => {
      const req = request(app).post(`/api/v1/bookings/${bookingId}/cancel`);
      return token ? req.set('Authorization', `Bearer ${token}`) : req;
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

      const { signAccessToken } = await import('../src/common/utils/jwt.util.js');
      const stranger = await request(app)
        .post(`/api/v1/bookings/${created.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${signAccessToken({ userId: await newUser(), role: 'customer' })}`);
      expect(stranger.status).toBe(404);
      const own = await request(app)
        .post(`/api/v1/bookings/${created.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${signAccessToken({ userId, role: 'customer' })}`);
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

    it('answers 401 for anonymous or guest-token cancel requests and does not refund', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const confirmed = await confirmedBooking(show, show.standard.slice(0, 1));

      expect(
        (
          await request(app)
            .post(`/api/v1/bookings/${confirmed.bookingId}/cancel`)
            .set('X-Guest-Booking-Token', 'wrong-token')
        ).status,
      ).toBe(401);
      expect((await cancel(confirmed.bookingId)).status).toBe(401);
      expect(refund).not.toHaveBeenCalled();
      const booking = await knex('core.bookings').where({ id: confirmed.bookingId }).first();
      expect(booking.status).toBe('confirmed');
    });

    it('refuses a booking that is not confirmed', async () => {
      const show = await newShow({ startsIn: '3 hours' });
      const { res, token } = await guestBooking(show, show.standard.slice(0, 1));
      const cancelled = await cancel(res.body.data.id, token);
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
