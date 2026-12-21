import { createHmac } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  getBooking: vi.fn(),
  notifyPaymentResult: vi.fn(),
  payments: [] as Array<Record<string, unknown>>,
}));

vi.mock('../src/config/database.js', () => ({ getDb: mocks.getDb }));
vi.mock('../src/modules/payments/core.client.js', () => ({
  coreClient: {
    getBooking: mocks.getBooking,
    notifyPaymentResult: mocks.notifyPaymentResult,
  },
}));

import { signServiceJwt } from '@cinema/shared-utils';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

class PaymentQuery {
  private readonly filters = new Map<string, unknown>();
  private readonly inFilters = new Map<string, unknown[]>();
  private insertedRows: Array<Record<string, unknown>> = [];

  constructor(private readonly table: string) {}

  where(keyOrFilters: string | Record<string, unknown>, value?: unknown): this {
    if (typeof keyOrFilters === 'string') {
      this.filters.set(keyOrFilters.split('.').at(-1) ?? keyOrFilters, value);
    } else {
      for (const [key, filterValue] of Object.entries(keyOrFilters)) {
        this.filters.set(key.split('.').at(-1) ?? key, filterValue);
      }
    }
    return this;
  }

  whereIn(key: string, values: unknown[]): this {
    this.inFilters.set(key.split('.').at(-1) ?? key, values);
    return this;
  }

  onConflict(): this {
    return this;
  }

  ignore(): this {
    return this;
  }

  returning(): this {
    return this;
  }

  async first(): Promise<Record<string, unknown> | undefined> {
    return this.matchingRows()[0];
  }

  insert(values: Record<string, unknown>): this {
    const row = {
      id: `payment-${mocks.payments.length + 1}`,
      provider: 'mock',
      status: 'initiated',
      processed_at: null,
      ...values,
    };
    mocks.payments.push(row);
    this.insertedRows = [row];
    return this;
  }

  then<TResult1 = Array<Record<string, unknown>>, TResult2 = never>(
    onfulfilled?:
      ((value: Array<Record<string, unknown>>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.insertedRows).then(onfulfilled, onrejected);
  }

  private matchingRows(): Array<Record<string, unknown>> {
    return mocks.payments.filter((row) => {
      return (
        [...this.filters].every(([key, value]) => row[key] === value) &&
        [...this.inFilters].every(([key, values]) => values.includes(row[key]))
      );
    });
  }
}

interface FakeDatabase {
  (table: string): PaymentQuery;
}

function createFakeDatabase(): FakeDatabase {
  return ((table: string) => new PaymentQuery(table)) as FakeDatabase;
}

function customerToken(overrides: Record<string, unknown> = {}): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: 'customer-1',
    iss: env.JWT_ISSUER,
    aud: env.JWT_AUDIENCE,
    exp: Math.floor(Date.now() / 1000) + 600,
    ...overrides,
  });
  const signature = createHmac('sha256', env.JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function serviceToken(scope: string): string {
  return signServiceJwt({
    sub: 'core-service',
    aud: 'payment-service',
    scope: [scope],
    secret: env.SERVICE_JWT_SECRET,
    issuer: env.SERVICE_JWT_ISSUER,
  });
}

const bookingId = 'c41b1b5b-1e3c-47ac-9f4e-91d1d25a737c';

describe('payment-service security and API contracts', () => {
  const app = createApp();

  beforeEach(() => {
    mocks.payments.length = 0;
    mocks.getDb.mockReturnValue(createFakeDatabase());
    mocks.getBooking.mockReset();
    mocks.notifyPaymentResult.mockReset();
  });

  it('rejects missing, malformed, expired, wrong-audience, and refresh customer JWTs', async () => {
    const responses = await Promise.all([
      request(app).post('/api/v1/payments').send({ bookingId, method: 'mock' }),
      request(app)
        .post('/api/v1/payments')
        .set('Authorization', 'Bearer invalid.token.value')
        .send({ bookingId, method: 'mock' }),
      request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken({ exp: 1 })}`)
        .send({ bookingId, method: 'mock' }),
      request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken({ aud: 'other-api' })}`)
        .send({ bookingId, method: 'mock' }),
      request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken({ type: 'refresh' })}`)
        .send({ bookingId, method: 'mock' }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
    expect(mocks.getBooking).not.toHaveBeenCalled();
    expect(mocks.payments).toHaveLength(0);
  });

  it('hides another customer’s booking, safely stores injection-shaped keys, and rejects XSS input', async () => {
    mocks.getBooking.mockResolvedValue({
      id: bookingId,
      userId: 'different-customer',
      status: 'pending_payment',
      totalVnd: 100000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    const deniedOwner = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${customerToken()}`)
      .set('Idempotency-Key', 'payment-key-001')
      .send({ bookingId, method: 'mock' });
    const injectedKey = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${customerToken()}`)
      .set('Idempotency-Key', "' OR 1=1 --")
      .send({ bookingId, method: 'mock' });
    const xss = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${customerToken()}`)
      .set('Idempotency-Key', 'payment-key-002')
      .send({ bookingId, method: '<script>alert(1)</script>' });

    expect(deniedOwner.status).toBe(404);
    expect(deniedOwner.body.error.code).toBe('BOOKING_NOT_FOUND');
    expect(injectedKey.status).toBe(404);
    expect(injectedKey.body.error.code).toBe('BOOKING_NOT_FOUND');

    mocks.getBooking.mockResolvedValue({
      id: bookingId,
      userId: 'customer-1',
      status: 'pending_payment',
      totalVnd: 100000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const safelyHandledInjection = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${customerToken()}`)
      .set('Idempotency-Key', "' OR 1=1 --")
      .send({ bookingId, method: 'mock' });
    expect(xss.status).toBe(400);
    expect(xss.headers['content-type']).toContain('application/json');
    expect(xss.text).not.toContain('<script>');
    expect(safelyHandledInjection.status).toBe(201);
    expect(mocks.payments[0]?.idempotency_key).toBe("' OR 1=1 --");
  });

  it('creates an owned payment once and safely replays the same idempotency key', async () => {
    mocks.getBooking.mockResolvedValue({
      id: bookingId,
      userId: 'customer-1',
      status: 'pending_payment',
      totalVnd: 250000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    const postPayment = () =>
      request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken()}`)
        .set('Idempotency-Key', 'payment-key-003')
        .send({ bookingId, method: 'mock' });
    const created = await postPayment();
    const replay = await postPayment();

    expect(created.status).toBe(201);
    expect(created.body.data.amountVnd).toBe(250000);
    expect(replay.status).toBe(200);
    expect(replay.body.data.paymentId).toBe(created.body.data.paymentId);
    expect(mocks.payments).toHaveLength(1);
  });

  it('enforces internal service scopes and rejects invalid webhook signatures', async () => {
    const missingServiceToken = await request(app).get(
      `/internal/payments/by-booking/${bookingId}`,
    );
    const wrongScope = await request(app)
      .get(`/internal/payments/by-booking/${bookingId}`)
      .set('Authorization', `Bearer ${serviceToken('payment:refund')}`);
    const invalidWebhook = await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', 'invalid')
      .set('x-payment-timestamp', String(Math.floor(Date.now() / 1000)))
      .send('{"eventId":"event-1"}');

    expect(missingServiceToken.status).toBe(401);
    expect(wrongScope.status).toBe(403);
    expect(invalidWebhook.status).toBe(401);
    expect(invalidWebhook.body.error.code).toBe('INVALID_SIGNATURE');
    expect(mocks.payments).toHaveLength(0);
  });

  it('does not reflect an untrusted CORS origin', async () => {
    const response = await request(app)
      .options('/api/v1/payments')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBe(env.WEB_ORIGIN);
    expect(response.headers['access-control-allow-origin']).not.toBe('https://attacker.example');
  });
});
