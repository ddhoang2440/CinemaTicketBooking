import { createHmac, randomBytes, randomUUID } from 'node:crypto';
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
import { signServiceJwt } from '@cinema/shared-utils';
import type { env as appEnv } from '../src/config/env.js';
import type { signWebhook as signWebhookFn } from '../src/modules/webhooks/webhook.signature.js';
import type { coreClient as CoreClient, CoreBooking } from '../src/modules/payments/core.client.js';

/**
 * BO-03 — payments, HMAC webhook, replay protection, late-payment compensation, refunds.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

// Needs a PostgreSQL URL with CREATEDB; the suite creates and drops its own database.
const adminUrl = process.env.BO01_TEST_DATABASE_URL;

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'db',
  'migrations',
);

const hex = (bytes = 4): string => randomBytes(bytes).toString('hex');

function urlForDatabase(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

describe.skipIf(!adminUrl)('BO-03 payments, webhook and refunds', () => {
  const dbName = `bo03_pay_${hex()}`;
  let admin: pg.Client;
  let knex: Knex;
  let app: Express;
  let closeAppDb: () => Promise<void>;
  let env: typeof appEnv;
  let signWebhook: typeof signWebhookFn;
  let getBooking: MockInstance<typeof CoreClient.getBooking>;
  let notify: MockInstance<typeof CoreClient.notifyPaymentResult>;

  const bookings = new Map<string, CoreBooking>();

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName}" ENCODING 'UTF8' TEMPLATE template0`);
    const dbUrl = urlForDatabase(adminUrl ?? '', dbName);

    knex = knexFactory({
      client: 'pg',
      connection: dbUrl,
      searchPath: ['payment'],
      pool: { min: 1, max: 5 },
      migrations: {
        directory: migrationsDir,
        schemaName: 'payment',
        tableName: 'knex_migrations',
        extension: 'ts',
        loadExtensions: ['.ts'],
      },
    });
    await knex.raw('CREATE SCHEMA IF NOT EXISTS payment');
    await knex.migrate.latest();

    // env is parsed at import time, so configure it before loading the app.
    process.env.DATABASE_URL = dbUrl;
    ({ env } = await import('../src/config/env.js'));
    ({ signWebhook } = await import('../src/modules/webhooks/webhook.signature.js'));
    const { createApp } = await import('../src/app.js');
    const { closeDb } = await import('../src/config/database.js');
    const { coreClient } = await import('../src/modules/payments/core.client.js');
    closeAppDb = closeDb;
    getBooking = vi.spyOn(coreClient, 'getBooking').mockImplementation(async (id) => {
      return bookings.get(id) ?? null;
    });
    notify = vi.spyOn(coreClient, 'notifyPaymentResult');
    app = createApp();
  }, 60_000);

  afterEach(() => {
    notify.mockReset();
    getBooking.mockClear();
  });

  afterAll(async () => {
    await closeAppDb?.();
    await knex?.destroy();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await admin.end();
    }
  }, 30_000);

  // ---- helpers ----------------------------------------------------------------------------

  function customerToken(userId: string, overrides: Record<string, unknown> = {}): string {
    const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const head = b64({ alg: 'HS256', typ: 'JWT' });
    const body = b64({
      sub: userId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 600,
      ...overrides,
    });
    const sig = createHmac('sha256', env.JWT_SECRET).update(`${head}.${body}`).digest('base64url');
    return `${head}.${body}.${sig}`;
  }

  function serviceToken(scope: string, aud = 'payment-service'): string {
    return signServiceJwt({
      sub: 'core-service',
      aud,
      scope: [scope],
      secret: env.SERVICE_JWT_SECRET,
      issuer: env.SERVICE_JWT_ISSUER,
    });
  }

  function newBooking(overrides: Partial<CoreBooking> = {}): CoreBooking {
    const booking: CoreBooking = {
      id: randomUUID(),
      bookingCode: hex(5).toUpperCase(),
      userId: randomUUID(),
      status: 'pending_payment',
      totalVnd: 250000,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      ...overrides,
    };
    bookings.set(booking.id, booking);
    return booking;
  }

  function createPayment(
    booking: CoreBooking,
    options: { key?: string | null; token?: string | null; body?: Record<string, unknown> } = {},
  ) {
    const { key = `idem-${hex(6)}`, token = customerToken(booking.userId ?? ''), body } = options;
    const req = request(app).post('/api/v1/payments');
    if (token) req.set('Authorization', `Bearer ${token}`);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body ?? { bookingId: booking.id, method: 'mock' });
  }

  async function newPayment(booking = newBooking()) {
    const res = await createPayment(booking);
    expect(res.status).toBe(201);
    return { booking, paymentId: res.body.data.paymentId as string };
  }

  interface SignedBody {
    eventId: string;
    paymentId: string;
    status: 'succeeded' | 'failed';
  }

  function webhook(
    event: SignedBody,
    options: { timestamp?: number; signature?: string; rawBody?: string } = {},
  ) {
    const rawBody = options.rawBody ?? JSON.stringify(event);
    const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
    return request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', timestamp)
      .set('X-Payment-Signature', options.signature ?? signWebhook(timestamp, rawBody))
      .send(rawBody);
  }

  const evt = (paymentId: string, status: 'succeeded' | 'failed' = 'succeeded'): SignedBody => ({
    eventId: `evt_${hex(6)}`,
    paymentId,
    status,
  });

  const count = async (table: string, where: Record<string, unknown> = {}): Promise<number> =>
    Number((await knex(table).where(where).count('* as n').first())?.n);

  const payment = (id: string) => knex('payments').where({ id }).first();

  // ---- POST /api/v1/payments -------------------------------------------------------------

  describe('create payment', () => {
    it('creates an initiated mock payment for the owner with a payment URL', async () => {
      const booking = newBooking();
      const res = await createPayment(booking);

      expect(res.status).toBe(201);
      expect(res.body.data).toEqual({
        paymentId: expect.any(String),
        bookingId: booking.id,
        status: 'initiated',
        amountVnd: 250000,
        paymentUrl: `${env.WEB_ORIGIN}/booking/payment/${res.body.data.paymentId}?bookingId=${booking.id}`,
      });
      expect(res.body.meta.requestId).toEqual(expect.any(String));
      const row = await payment(res.body.data.paymentId);
      expect(row).toMatchObject({ provider: 'mock', status: 'initiated' });
      expect(Number(row.amount_vnd)).toBe(250000);
    });

    it('replays the same payment for the same idempotency key', async () => {
      const booking = newBooking();
      const key = `idem-${hex(6)}`;
      const first = await createPayment(booking, { key });
      const second = await createPayment(booking, { key });

      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.data.paymentId).toBe(first.body.data.paymentId);
      expect(await count('payments', { booking_id: booking.id })).toBe(1);
    });

    it("answers 404 for someone else's or an unknown booking", async () => {
      const booking = newBooking();
      const other = await createPayment(booking, { token: customerToken(randomUUID()) });
      expect(other.status).toBe(404);
      expect(other.body.error.code).toBe('BOOKING_NOT_FOUND');

      const unknown = await createPayment(booking, {
        body: { bookingId: randomUUID(), method: 'mock' },
      });
      expect(unknown.status).toBe(404);
      expect(await count('payments', { booking_id: booking.id })).toBe(0);
    });

    it('answers 409 when the booking is not pending_payment and 410 when the hold expired', async () => {
      const confirmed = newBooking({ status: 'confirmed' });
      const notPayable = await createPayment(confirmed);
      expect(notPayable.status).toBe(409);
      expect(notPayable.body.error.code).toBe('BOOKING_NOT_PAYABLE');

      const expired = newBooking({ expiresAt: new Date(Date.now() - 1000).toISOString() });
      const gone = await createPayment(expired);
      expect(gone.status).toBe(410);
      expect(gone.body.error.code).toBe('HOLD_EXPIRED');
    });

    it('answers 409 PAYMENT_ALREADY_SUCCEEDED when the booking already has a succeeded payment', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { booking, paymentId } = await newPayment();
      expect((await webhook(evt(paymentId))).status).toBe(200);

      const again = await createPayment(booking);
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('PAYMENT_ALREADY_SUCCEEDED');
    });

    it('requires a valid customer JWT, Idempotency-Key and body', async () => {
      const booking = newBooking();
      expect((await createPayment(booking, { token: null })).status).toBe(401);
      expect((await createPayment(booking, { token: 'not.a.jwt' })).status).toBe(401);
      expect(
        (await createPayment(booking, { token: customerToken('x', { aud: 'other' }) })).status,
      ).toBe(401);
      expect((await createPayment(booking, { token: customerToken('x', { exp: 1 }) })).status).toBe(
        401,
      );
      const refresh = customerToken(booking.userId ?? '', { type: 'refresh' });
      expect((await createPayment(booking, { token: refresh })).status).toBe(401);
      expect((await createPayment(booking, { key: null })).status).toBe(400);
      expect((await createPayment(booking, { key: 'short' })).status).toBe(400);
      expect(
        (await createPayment(booking, { body: { bookingId: booking.id, method: 'card' } })).status,
      ).toBe(400);
      expect(await count('payments', { booking_id: booking.id })).toBe(0);
    });
  });

  // ---- POST /api/v1/payments/webhook -----------------------------------------------------

  describe('webhook', () => {
    it('processes a validly signed success: core called once, payment succeeded', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { booking, paymentId } = await newPayment();
      const event = evt(paymentId);

      const res = await webhook(event);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        eventId: event.eventId,
        duplicate: false,
        paymentStatus: 'succeeded',
        bookingStatus: 'confirmed',
      });
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(booking.id, {
        paymentId,
        eventId: event.eventId,
        status: 'succeeded',
        amountVnd: 250000,
        idempotencyKey: `payment-result-${event.eventId}`,
      });
      const row = await payment(paymentId);
      expect(row.status).toBe('succeeded');
      expect(row.processed_at).not.toBeNull();
      expect(await count('payment_events', { payment_id: paymentId })).toBe(1);
    });

    it('rejects a wrong signature with 401 and writes nothing', async () => {
      const { paymentId } = await newPayment();
      const event = evt(paymentId);

      const res = await webhook(event, { signature: 'f'.repeat(64) });
      const missing = await request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(event));
      const short = await webhook(event, { signature: 'abcd' });

      for (const r of [res, missing, short]) {
        expect(r.status).toBe(401);
        expect(r.body.error.code).toBe('INVALID_SIGNATURE');
      }
      expect(notify).not.toHaveBeenCalled();
      expect(await count('payment_events', { payment_id: paymentId })).toBe(0);
      expect((await payment(paymentId)).status).toBe('initiated');
    });

    it('rejects a stale or future timestamp with 401', async () => {
      const { paymentId } = await newPayment();
      const now = Math.floor(Date.now() / 1000);
      for (const timestamp of [now - 301, now + 301]) {
        const rawBody = JSON.stringify(evt(paymentId));
        const res = await webhook(JSON.parse(rawBody), {
          timestamp,
          rawBody,
          signature: signWebhook(String(timestamp), rawBody),
        });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_SIGNATURE');
      }
      expect(notify).not.toHaveBeenCalled();
      expect(await count('payment_events', { payment_id: paymentId })).toBe(0);
    });

    it('rejects a tampered body with 401', async () => {
      const { paymentId } = await newPayment();
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signedFor = JSON.stringify({ ...evt(paymentId), status: 'failed' });
      const tampered = signedFor.replace('failed', 'succeeded');

      const res = await webhook(JSON.parse(tampered), {
        rawBody: tampered,
        signature: signWebhook(timestamp, signedFor),
      });

      expect(res.status).toBe(401);
      expect(notify).not.toHaveBeenCalled();
      expect((await payment(paymentId)).status).toBe('initiated');
    });

    it('rejects a signed but invalid body with 400 and an unknown payment with 404', async () => {
      const bad = await webhook({ eventId: '', paymentId: 'nope', status: 'succeeded' });
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      const notJson = await webhook({} as SignedBody, { rawBody: 'not json' });
      expect(notJson.status).toBe(400);

      const unknown = await webhook(evt(randomUUID()));
      expect(unknown.status).toBe(404);
      expect(unknown.body.error.code).toBe('PAYMENT_NOT_FOUND');
      expect(notify).not.toHaveBeenCalled();
    });

    it('does not process a replayed event twice: one core call and one event row', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { paymentId } = await newPayment();
      const event = evt(paymentId);

      const first = await webhook(event);
      const replay = await webhook(event);
      // CT-07: five deliveries of the same event, three of them concurrent.
      const concurrent = await Promise.all([webhook(event), webhook(event), webhook(event)]);

      expect(first.body.data.duplicate).toBe(false);
      for (const r of [replay, ...concurrent]) {
        expect(r.status).toBe(200);
        expect(r.body.data).toEqual({
          eventId: event.eventId,
          duplicate: true,
          paymentStatus: 'succeeded',
        });
      }
      expect(notify).toHaveBeenCalledTimes(1);
      expect(await count('payment_events', { provider_event_id: event.eventId })).toBe(1);
      expect(await count('refunds', { payment_id: paymentId })).toBe(0);
    });

    it('records a second different event for a settled payment without changing anything', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { paymentId } = await newPayment();
      await webhook(evt(paymentId, 'succeeded'));

      const second = await webhook(evt(paymentId, 'failed'));

      expect(second.status).toBe(200);
      expect(second.body.data).toMatchObject({ duplicate: false, paymentStatus: 'succeeded' });
      expect(notify).toHaveBeenCalledTimes(1);
      expect((await payment(paymentId)).status).toBe('succeeded');
      expect(await count('payment_events', { payment_id: paymentId })).toBe(2);
    });

    it('answers 502 when core fails, records nothing, and a retry succeeds', async () => {
      const { AppError } = await import('../src/common/errors/AppError.js');
      notify.mockRejectedValueOnce(new AppError(502, 'CORE_UNAVAILABLE', 'down'));
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { paymentId } = await newPayment();
      const event = evt(paymentId);

      const failed = await webhook(event);
      expect(failed.status).toBe(502);
      expect(failed.body.error.code).toBe('CORE_UNAVAILABLE');
      expect(await count('payment_events', { payment_id: paymentId })).toBe(0);
      expect((await payment(paymentId)).status).toBe('initiated');

      const retry = await webhook(event);
      expect(retry.status).toBe(200);
      expect(retry.body.data.duplicate).toBe(false);
      expect((await payment(paymentId)).status).toBe('succeeded');
      expect(await count('payment_events', { payment_id: paymentId })).toBe(1);
    });

    it.each([404, 409])(
      'answers 409 CORE_REJECTED when core rejects permanently (%i), so the provider stops retrying',
      async (coreStatus) => {
        const { paymentId } = await newPayment();
        const fetchSpy = vi
          .spyOn(globalThis, 'fetch')
          .mockResolvedValueOnce(new Response('{}', { status: coreStatus }));
        try {
          const res = await webhook(evt(paymentId));
          expect(res.status).toBe(409);
          expect(res.body.error.code).toBe('CORE_REJECTED');
        } finally {
          fetchSpy.mockRestore();
        }
        expect(await count('payment_events', { payment_id: paymentId })).toBe(0);
        expect((await payment(paymentId)).status).toBe('initiated');
      },
    );

    it('refunds a late payment: core refund_pending -> payment refunded + compensation refund', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'refund_pending' });
      const { booking, paymentId } = await newPayment();
      const event = evt(paymentId);

      const res = await webhook(event);
      const replay = await webhook(event);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        duplicate: false,
        paymentStatus: 'refunded',
        bookingStatus: 'refund_pending',
      });
      expect(replay.body.data.duplicate).toBe(true);
      expect(notify).toHaveBeenCalledTimes(1);
      const row = await payment(paymentId);
      expect(row.status).toBe('refunded');
      const refunds = await knex('refunds').where({ payment_id: paymentId });
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        booking_id: booking.id,
        reason: 'hold_expired_compensation',
        status: 'refunded',
        idempotency_key: `compensation-${paymentId}`,
      });
      expect(Number(refunds[0].amount_vnd)).toBe(250000);
      expect(refunds[0].processed_at).not.toBeNull();
    });

    it('marks the payment failed on a failed outcome without a refund', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'payment_failed' });
      const { paymentId } = await newPayment();

      const res = await webhook(evt(paymentId, 'failed'));

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        paymentStatus: 'failed',
        bookingStatus: 'payment_failed',
      });
      expect((await payment(paymentId)).status).toBe('failed');
      expect(await count('refunds', { payment_id: paymentId })).toBe(0);
    });
  });

  // ---- POST /api/v1/payments/:id/mock-complete -------------------------------------------

  describe('mock-complete', () => {
    const complete = (paymentId: string, token: string, outcome: string = 'succeeded') =>
      request(app)
        .post(`/api/v1/payments/${paymentId}/mock-complete`)
        .set('Authorization', `Bearer ${token}`)
        .send({ outcome });

    it('lets the owner complete a payment through the signed webhook path', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const { booking, paymentId } = await newPayment();

      const res = await complete(paymentId, customerToken(booking.userId ?? ''));

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        paymentId,
        paymentStatus: 'succeeded',
        bookingStatus: 'confirmed',
      });
      expect(notify).toHaveBeenCalledTimes(1);
      expect(await count('payment_events', { payment_id: paymentId })).toBe(1);
    });

    it('supports a failed outcome', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'payment_failed' });
      const { booking, paymentId } = await newPayment();
      const res = await complete(paymentId, customerToken(booking.userId ?? ''), 'failed');
      expect(res.body.data).toMatchObject({
        paymentStatus: 'failed',
        bookingStatus: 'payment_failed',
      });
    });

    it('answers 404 for a non-owner or unknown payment and 400 for a bad outcome', async () => {
      const { booking, paymentId } = await newPayment();
      const stranger = await complete(paymentId, customerToken(randomUUID()));
      expect(stranger.status).toBe(404);
      expect(stranger.body.error.code).toBe('PAYMENT_NOT_FOUND');
      expect((await complete(randomUUID(), customerToken(randomUUID()))).status).toBe(404);
      expect((await complete(paymentId, customerToken(booking.userId ?? ''), 'maybe')).status).toBe(
        400,
      );
      expect(notify).not.toHaveBeenCalled();
      expect((await payment(paymentId)).status).toBe('initiated');
    });

    it('answers 404 in production', async () => {
      const { booking, paymentId } = await newPayment();
      env.NODE_ENV = 'production';
      try {
        const res = await complete(paymentId, customerToken(booking.userId ?? ''));
        expect(res.status).toBe(404);
      } finally {
        env.NODE_ENV = 'test';
      }
      expect(notify).not.toHaveBeenCalled();
      expect((await payment(paymentId)).status).toBe('initiated');
    });
  });

  // ---- POST /internal/payments/:id/refund ------------------------------------------------

  describe('internal refund', () => {
    async function succeededPayment() {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const made = await newPayment();
      await webhook(evt(made.paymentId));
      return made;
    }

    const refund = (
      paymentId: string,
      body: Record<string, unknown>,
      token: string | null = serviceToken('payment:refund'),
    ) => {
      const req = request(app).post(`/internal/payments/${paymentId}/refund`);
      if (token) req.set('Authorization', `Bearer ${token}`);
      return req.send(body);
    };

    it('refunds fully once and replays the same refund for the same key', async () => {
      const { booking, paymentId } = await succeededPayment();
      const body = {
        bookingId: booking.id,
        amountVnd: 250000,
        reason: 'customer_cancelled',
        idempotencyKey: `cancel-${booking.id}`,
      };

      const first = await refund(paymentId, body);
      const second = await refund(paymentId, body);

      expect(first.status).toBe(200);
      expect(first.body.data).toEqual({ refundId: expect.any(String), status: 'refunded' });
      expect(second.status).toBe(200);
      expect(second.body.data.refundId).toBe(first.body.data.refundId);
      expect((await payment(paymentId)).status).toBe('refunded');
      expect(await count('refunds', { payment_id: paymentId })).toBe(1);
    });

    it('requires a service JWT with the payment:refund scope', async () => {
      const { booking, paymentId } = await succeededPayment();
      const body = {
        bookingId: booking.id,
        amountVnd: 250000,
        reason: 'customer_cancelled',
        idempotencyKey: `cancel-${booking.id}`,
      };
      expect((await refund(paymentId, body, null)).status).toBe(401);
      expect(
        (await refund(paymentId, body, serviceToken('payment:refund', 'core-service'))).status,
      ).toBe(401);
      expect((await refund(paymentId, body, serviceToken('payment:read'))).status).toBe(403);
      expect(await count('refunds', { payment_id: paymentId })).toBe(0);
    });

    it('answers 409 for another booking, a partial amount or an unsettled payment', async () => {
      const { booking, paymentId } = await succeededPayment();
      const base = {
        bookingId: booking.id,
        amountVnd: 250000,
        reason: 'customer_cancelled',
        idempotencyKey: `cancel-${hex(6)}`,
      };
      expect((await refund(paymentId, { ...base, bookingId: randomUUID() })).status).toBe(409);
      expect((await refund(paymentId, { ...base, amountVnd: 100000 })).status).toBe(409);

      const fresh = await newPayment();
      const unsettled = await refund(fresh.paymentId, { ...base, bookingId: fresh.booking.id });
      expect(unsettled.status).toBe(409);

      expect((await refund(randomUUID(), base)).status).toBe(404);
      expect((await refund(paymentId, { ...base, extra: 1 })).status).toBe(400);
      expect(await count('refunds', { payment_id: paymentId })).toBe(0);
      expect((await payment(paymentId)).status).toBe('succeeded');
    });
  });

  // ---- GET /internal/payments/by-booking/:bookingId --------------------------------------

  describe('by-booking', () => {
    const byBooking = (id: string, token: string | null = serviceToken('payment:read')) => {
      const req = request(app).get(`/internal/payments/by-booking/${id}`);
      if (token) req.set('Authorization', `Bearer ${token}`);
      return req;
    };

    it('returns the latest payment of the booking', async () => {
      const booking = newBooking();
      await createPayment(booking);
      const latest = await createPayment(booking);
      expect(latest.status).toBe(201);

      const res = await byBooking(booking.id);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        id: latest.body.data.paymentId,
        bookingId: booking.id,
        provider: 'mock',
        status: 'initiated',
        amountVnd: 250000,
        processedAt: null,
      });
    });

    it('prefers the paid payment over a newer unpaid attempt', async () => {
      notify.mockResolvedValue({ bookingId: 'x', bookingStatus: 'confirmed' });
      const booking = newBooking();
      const paid = (await createPayment(booking)).body.data.paymentId as string;
      const stray = await createPayment(booking);
      expect(stray.status).toBe(201);
      await webhook(evt(paid));

      const res = await byBooking(booking.id);

      expect(res.body.data).toMatchObject({ id: paid, status: 'succeeded' });
    });

    it('requires payment:read and answers 404 without a payment', async () => {
      expect((await byBooking(randomUUID(), null)).status).toBe(401);
      expect((await byBooking(randomUUID(), serviceToken('payment:refund'))).status).toBe(403);
      const none = await byBooking(randomUUID());
      expect(none.status).toBe(404);
      expect(none.body.error.code).toBe('PAYMENT_NOT_FOUND');
    });
  });
});
