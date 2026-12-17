import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import knex, { type Knex } from 'knex';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { signServiceJwt } from '@cinema/shared-utils';
import { AppError } from '../src/common/errors/AppError.js';
import {
  extractPgError,
  isPgErrorCode,
  isTransientPgError,
  mapPgError,
  throwMappedPgError,
} from '../src/common/errors/pgErrors.js';
import {
  assertCinemaScope,
  optionalAuth,
  requireActorOrGuest,
  requireAuth,
  requireRoles,
  requireServiceAuth,
} from '../src/common/middleware/auth.js';
import { errorHandler } from '../src/common/middleware/errorHandler.js';
import { requestIdMiddleware } from '../src/common/middleware/requestId.js';
import {
  getValidatedQuery,
  isoDateSchema,
  isoDateTimeSchema,
  nonNegativeIntSchema,
  uuidParam,
  uuidParamSchema,
  uuidSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../src/common/validators/index.js';
import { closeDb, getDb, withTransaction } from '../src/config/database.js';
import {
  DEV_PLACEHOLDER_DB_PASSWORD,
  DEV_PLACEHOLDER_JWT_SECRET,
  DEV_PLACEHOLDER_SERVICE_JWT_SECRET,
  env,
  parseEnv,
} from '../src/config/env.js';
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
const coreMigrationCount = readdirSync(migrationsDir).filter((file) => file.endsWith('.ts')).length;
const seedsDir = path.resolve(__dirname, '../db/seeds');

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signTestUserJwt(
  payload: Record<string, unknown>,
  options: { secret?: string; alg?: string } = {},
): string {
  const header = { alg: options.alg ?? 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = createHmac('sha256', options.secret ?? env.JWT_SECRET)
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

function buildTestExpressApp() {
  const app = express();
  app.use(express.json());
  app.use(requestIdMiddleware);

  app.get('/public-optional', optionalAuth, (req: Request, res: Response) => {
    res.json({ data: { auth: req.auth ?? null } });
  });

  app.get('/actor-or-guest', requireActorOrGuest, (req: Request, res: Response) => {
    res.json({ data: { auth: req.auth } });
  });

  app.get('/user-only', requireAuth, (req: Request, res: Response) => {
    res.json({ data: { auth: req.auth } });
  });

  app.post(
    '/cinemas/:cinemaId/staff-action',
    requireAuth,
    requireRoles('staff', 'manager', 'admin'),
    (req: Request, res: Response) => {
      res.json({ data: { cinemaId: req.params['cinemaId'], auth: req.auth } });
    },
  );

  app.post(
    '/showtime-scope-check/:cinemaId',
    requireAuth,
    requireRoles('staff', 'manager', 'admin'),
    (req: Request, res: Response) => {
      assertCinemaScope(req.auth, String(req.params['cinemaId']));
      res.json({ data: { ok: true } });
    },
  );

  app.post(
    '/manager-resource-check',
    requireAuth,
    requireRoles('manager', 'admin'),
    (req: Request, res: Response) => {
      const targetCinemaId = String(req.headers['x-resolved-cinema-id'] ?? '');
      assertCinemaScope(req.auth, targetCinemaId, ['manager', 'admin']);
      res.json({ data: { ok: true } });
    },
  );

  app.get(
    '/scoped-query-check',
    requireAuth,
    requireRoles('staff', 'manager', 'admin'),
    (_req: Request, res: Response) => {
      res.json({ data: { ok: true } });
    },
  );

  app.post(
    '/scoped-body-check',
    requireAuth,
    requireRoles('staff', 'manager', 'admin'),
    (_req: Request, res: Response) => {
      res.json({ data: { ok: true } });
    },
  );

  app.post(
    '/customer-only',
    requireAuth,
    requireRoles('customer'),
    (req: Request, res: Response) => {
      res.json({ data: { userId: req.auth?.type === 'user' ? req.auth.userId : null } });
    },
  );

  app.post('/admin-only', requireAuth, requireRoles('admin'), (req: Request, res: Response) => {
    res.json({ data: { userId: req.auth?.type === 'user' ? req.auth.userId : null } });
  });

  app.post(
    '/internal/holds/confirm',
    requireServiceAuth('core:holds:confirm'),
    (req: Request, res: Response) => {
      res.json({ data: { serviceClaims: req.serviceClaims } });
    },
  );

  const querySchema = z.object({
    date: isoDateSchema.optional(),
    cinemaId: uuidSchema.optional(),
  });
  const bodySchema = z.object({
    amountVnd: nonNegativeIntSchema,
    startsAt: isoDateTimeSchema,
  });

  app.get(
    '/validated/:showtimeId',
    validateParams(uuidParam('showtimeId')),
    validateQuery(querySchema),
    (req: Request, res: Response) => {
      const parsedQuery = getValidatedQuery<z.infer<typeof querySchema>>(res);
      res.json({
        data: {
          showtimeId: req.params['showtimeId'],
          query: parsedQuery,
        },
      });
    },
  );

  app.post('/validated-body', validateBody(bodySchema), (req: Request, res: Response) => {
    res.json({ data: req.body });
  });

  app.use(errorHandler);
  return app;
}

describe('M0 Foundation — Unit Tests (env, validators, pgErrors, auth/RBAC/service-JWT)', () => {
  const testApp = buildTestExpressApp();

  describe('env.ts', () => {
    it('parses NODE_ENV=test cleanly with >=32-char JWT defaults and core-service audience', () => {
      const parsed = parseEnv({ NODE_ENV: 'test' });
      expect(parsed.JWT_ISSUER).toBe('cinema-api');
      expect(parsed.JWT_AUDIENCE).toBe('cinema-web');
      expect(parsed.JWT_SECRET.length).toBeGreaterThanOrEqual(32);
      expect(parsed.SERVICE_JWT_ISSUER).toBe('cinema-internal');
      expect(parsed.SERVICE_JWT_AUDIENCE).toBe('core-service');
      expect(parsed.SERVICE_JWT_SECRET.length).toBeGreaterThanOrEqual(32);
    });

    it('rejects dev placeholder secrets/password in production and accepts real production values', () => {
      expect(() =>
        parseEnv({
          NODE_ENV: 'production',
          DATABASE_URL: `postgresql://user:${DEV_PLACEHOLDER_DB_PASSWORD}@db:5432/cinema`,
          JWT_SECRET: DEV_PLACEHOLDER_JWT_SECRET,
          SERVICE_JWT_SECRET: DEV_PLACEHOLDER_SERVICE_JWT_SECRET,
        }),
      ).toThrow();

      expect(() =>
        parseEnv({
          NODE_ENV: 'production',
          DATABASE_URL: 'postgresql://user:strong_prod_pw_123@db:5432/cinema',
          JWT_SECRET: 'short',
          SERVICE_JWT_SECRET: 'prod_service_jwt_secret_at_least_32_bytes_long',
        }),
      ).toThrow();

      const validProd = parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:strong_prod_pw_123@db:5432/cinema',
        JWT_SECRET: 'prod_user_jwt_secret_at_least_32_bytes_long',
        SERVICE_JWT_SECRET: 'prod_service_jwt_secret_at_least_32_bytes_long',
        QR_TOKEN_SECRET: 'prod_qr_token_secret_at_least_32_bytes_long',
      });
      expect(validProd.NODE_ENV).toBe('production');
      expect(validProd.SERVICE_JWT_AUDIENCE).toBe('core-service');
    });
  });

  describe('validators/index.ts (Express 5 safe)', () => {
    it('validates UUIDs, ISO datetimes, calendar dates, and non-negative integer VND amounts', () => {
      expect(uuidParamSchema.safeParse({ id: randomUUID() }).success).toBe(true);
      expect(uuidParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);

      expect(isoDateTimeSchema.safeParse('2026-11-28T14:30:00Z').success).toBe(true);
      expect(isoDateTimeSchema.safeParse('2026-11-28T14:30:00+07:00').success).toBe(true);
      expect(isoDateTimeSchema.safeParse('2026-11-28T14:30:00').success).toBe(false);

      expect(isoDateSchema.safeParse('2026-11-28').success).toBe(true);
      expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
      expect(isoDateSchema.safeParse('2026/11/28').success).toBe(false);

      expect(nonNegativeIntSchema.safeParse(0).success).toBe(true);
      expect(nonNegativeIntSchema.safeParse(95000).success).toBe(true);
      expect(nonNegativeIntSchema.safeParse(-1).success).toBe(false);
      expect(nonNegativeIntSchema.safeParse(95.5).success).toBe(false);
    });

    it('validates params, query (without mutating Express 5 req.query getter), and body via Supertest', async () => {
      const showtimeId = randomUUID();
      const cinemaId = randomUUID();

      const validGet = await request(testApp)
        .get(`/validated/${showtimeId}`)
        .query({ date: '2026-11-28', cinemaId });

      expect(validGet.status).toBe(200);
      expect(validGet.body.data).toEqual({
        showtimeId,
        query: { date: '2026-11-28', cinemaId },
      });

      const invalidParam = await request(testApp).get('/validated/bad-uuid');
      expect(invalidParam.status).toBe(422);
      expect(invalidParam.body.error.code).toBe('VALIDATION_ERROR');

      const invalidQuery = await request(testApp)
        .get(`/validated/${showtimeId}`)
        .query({ date: '2026-02-30' });
      expect(invalidQuery.status).toBe(422);
      expect(invalidQuery.body.error.code).toBe('VALIDATION_ERROR');

      const invalidBody = await request(testApp)
        .post('/validated-body')
        .send({ amountVnd: -500, startsAt: 'not-a-datetime' });
      expect(invalidBody.status).toBe(422);
      expect(invalidBody.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('pgErrors.ts', () => {
    it('extracts SQLSTATEs across cause chains with cycle protection and maps without leaking SQL/secrets', () => {
      const cyclic: Record<string, unknown> = { message: 'secret detail' };
      cyclic['cause'] = cyclic;
      expect(extractPgError(cyclic)).toBeNull();

      const wrappedOverlap = new Error('Knex query failed: INSERT INTO core.showtimes ...', {
        cause: {
          code: '23P01',
          constraint: 'showtime_no_room_overlap',
          detail: 'Key (auditorium_id)=(secret) conflicts with existing showtime',
          table: 'showtimes',
          schema: 'core',
        },
      });

      const mappedOverlap = mapPgError(wrappedOverlap);
      expect(mappedOverlap).toBeInstanceOf(AppError);
      expect(mappedOverlap?.statusCode).toBe(409);
      expect(mappedOverlap?.code).toBe('SHOWTIME_OVERLAP');
      expect(mappedOverlap?.message).not.toContain('core.showtimes');
      expect(mappedOverlap?.message).not.toContain('auditorium_id');

      expect(mapPgError({ code: '23505', constraint: 'uq_seat_hold_active' })?.code).toBe(
        'SEAT_UNAVAILABLE',
      );
      expect(mapPgError({ code: '23505', constraint: 'uq_hold_idempotency' })?.code).toBe(
        'IDEMPOTENCY_CONFLICT',
      );
      expect(mapPgError({ code: '23503' })?.code).toBe('REFERENCE_CONFLICT');
      expect(mapPgError({ code: '23514' })?.statusCode).toBe(422);
      expect(mapPgError({ code: '40001' })?.code).toBe('SERIALIZATION_CONFLICT');
      expect(mapPgError({ code: '40P01' })?.code).toBe('DEADLOCK_CONFLICT');
      expect(mapPgError({ code: '22P02' })?.statusCode).toBe(400);
      expect(mapPgError({ code: '99999' })).toBeNull();

      expect(isPgErrorCode(wrappedOverlap, '23P01')).toBe(true);
      expect(isTransientPgError({ originalError: { code: '40001' } })).toBe(true);
      expect(isTransientPgError({ parent: { code: '40P01' } })).toBe(true);
      expect(isTransientPgError({ code: '23505' })).toBe(false);

      // Dual-branch wrapper: non-PG .cause alongside PG .originalError / .parent must resolve via BFS
      const dualBranchOriginal = {
        cause: new Error('outer non-PG wrapper'),
        originalError: {
          code: '23505',
          constraint: 'uq_seat_hold_active',
        },
      };
      expect(extractPgError(dualBranchOriginal)).toEqual({
        code: '23505',
        constraint: 'uq_seat_hold_active',
      });
      const mappedDualBranch = mapPgError(dualBranchOriginal);
      expect(mappedDualBranch?.statusCode).toBe(409);
      expect(mappedDualBranch?.code).toBe('SEAT_UNAVAILABLE');

      const dualBranchParent = {
        cause: new Error('non-PG cause'),
        originalError: new Error('non-PG originalError'),
        parent: {
          code: '23P01',
          constraint: 'showtime_no_room_overlap',
        },
      };
      expect(mapPgError(dualBranchParent)?.code).toBe('SHOWTIME_OVERLAP');

      expect(() => throwMappedPgError(wrappedOverlap)).toThrow(AppError);
    });
  });

  describe('auth.ts — JWT failure paths, X-Guest-Session, and Service JWT', () => {
    it('fails closed on missing/malformed/expired/wrong-aud/wrong-iss/refresh JWTs', async () => {
      expect((await request(testApp).get('/user-only')).status).toBe(401);
      expect(
        (await request(testApp).get('/user-only').set('Authorization', 'Basic abc')).status,
      ).toBe(401);
      expect(
        (
          await request(testApp)
            .get('/user-only')
            .set('X-Guest-Session', 'valid-guest-session-token-123')
        ).status,
      ).toBe(401);

      const now = Math.floor(Date.now() / 1000);
      const badSigToken = signTestUserJwt(
        { sub: randomUUID(), iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE, exp: now + 300 },
        { secret: 'different_secret_that_is_also_at_least_32_bytes' },
      );
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${badSigToken}`))
          .status,
      ).toBe(401);

      const wrongIssToken = signTestUserJwt({
        sub: randomUUID(),
        iss: 'wrong-issuer',
        aud: env.JWT_AUDIENCE,
        exp: now + 300,
      });
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${wrongIssToken}`))
          .status,
      ).toBe(401);

      const wrongAudToken = signTestUserJwt({
        sub: randomUUID(),
        iss: env.JWT_ISSUER,
        aud: 'wrong-audience',
        exp: now + 300,
      });
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${wrongAudToken}`))
          .status,
      ).toBe(401);

      const expiredToken = signTestUserJwt({
        sub: randomUUID(),
        iss: env.JWT_ISSUER,
        aud: env.JWT_AUDIENCE,
        exp: now - 10,
      });
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${expiredToken}`))
          .status,
      ).toBe(401);

      const refreshToken = signTestUserJwt({
        sub: randomUUID(),
        iss: env.JWT_ISSUER,
        aud: env.JWT_AUDIENCE,
        exp: now + 300,
        type: 'refresh',
      });
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${refreshToken}`))
          .status,
      ).toBe(401);

      const nonUuidSubToken = signTestUserJwt({
        sub: 'not-a-uuid',
        iss: env.JWT_ISSUER,
        aud: env.JWT_AUDIENCE,
        exp: now + 300,
      });
      expect(
        (await request(testApp).get('/user-only').set('Authorization', `Bearer ${nonUuidSubToken}`))
          .status,
      ).toBe(401);
    });

    it('hashes valid X-Guest-Session via SHA-256 and refuses fallback when Authorization is invalid', async () => {
      const guestToken = 'guest-session-abc12345';
      const expectedHash = createHash('sha256').update(guestToken).digest('hex');

      const okRes = await request(testApp)
        .get('/actor-or-guest')
        .set('X-Guest-Session', guestToken);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.auth).toEqual({
        type: 'guest',
        guestTokenHash: expectedHash,
        ownerRef: `guest:${expectedHash}`,
      });

      const invalidGuest = await request(testApp)
        .get('/actor-or-guest')
        .set('X-Guest-Session', 'short');
      expect(invalidGuest.status).toBe(401);

      // Invalid Bearer token must fail closed (401) even when X-Guest-Session is valid
      const invalidBearerWithGuest = await request(testApp)
        .get('/actor-or-guest')
        .set('Authorization', 'Bearer invalid.jwt.token')
        .set('X-Guest-Session', guestToken);
      expect(invalidBearerWithGuest.status).toBe(401);

      const anonOptional = await request(testApp).get('/public-optional');
      expect(anonOptional.status).toBe(200);
      expect(anonOptional.body.data.auth).toBeNull();

      const invalidOptional = await request(testApp)
        .get('/public-optional')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(invalidOptional.status).toBe(401);
    });

    it('enforces exact core-service audience (rejecting cinema-services wildcard) and scope in requireServiceAuth', async () => {
      const validSvcToken = signServiceJwt({
        sub: 'payment-service',
        aud: 'core-service',
        scope: ['core:holds:confirm'],
        secret: env.SERVICE_JWT_SECRET,
        issuer: env.SERVICE_JWT_ISSUER,
      });

      const okRes = await request(testApp)
        .post('/internal/holds/confirm')
        .set('Authorization', `Bearer ${validSvcToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.serviceClaims.sub).toBe('payment-service');
      expect(okRes.body.data.serviceClaims.aud).toBe('core-service');

      const wildcardAudToken = signServiceJwt({
        sub: 'payment-service',
        aud: 'cinema-services',
        scope: ['core:holds:confirm'],
        secret: env.SERVICE_JWT_SECRET,
        issuer: env.SERVICE_JWT_ISSUER,
      });
      const wildcardRes = await request(testApp)
        .post('/internal/holds/confirm')
        .set('Authorization', `Bearer ${wildcardAudToken}`);
      expect(wildcardRes.status).toBe(401);

      const wrongScopeToken = signServiceJwt({
        sub: 'payment-service',
        aud: 'core-service',
        scope: ['core:holds:read'],
        secret: env.SERVICE_JWT_SECRET,
        issuer: env.SERVICE_JWT_ISSUER,
      });
      const wrongScopeRes = await request(testApp)
        .post('/internal/holds/confirm')
        .set('Authorization', `Bearer ${wrongScopeToken}`);
      expect(wrongScopeRes.status).toBe(403);
      expect(wrongScopeRes.body.error.code).toBe('FORBIDDEN');

      expect(() =>
        assertCinemaScope({ type: 'guest', guestTokenHash: 'abc', ownerRef: 'guest:abc' }, 'c1'),
      ).toThrow(AppError);

      // Direct middleware invocation check for empty roles list -> 403
      let capturedErr: unknown;
      requireRoles()(
        {
          auth: {
            type: 'user',
            userId: randomUUID(),
            email: 'a@b.c',
            roles: ['admin'],
            cinemaIds: [],
            roleAssignments: [{ role: 'admin', cinemaId: null }],
            ownerRef: `user:${randomUUID()}`,
          },
        } as unknown as Request,
        {} as Response,
        ((err?: unknown) => {
          capturedErr = err;
        }) as NextFunction,
      );
      expect(capturedErr).toBeInstanceOf(AppError);
      expect((capturedErr as AppError).statusCode).toBe(403);

      // Dual-role cinema scope isolation: staff@cinemaA + manager@cinemaB
      const cinemaA = randomUUID();
      const cinemaB = randomUUID();
      const dualRoleAuth = {
        type: 'user' as const,
        userId: randomUUID(),
        email: 'dual@cinema.test',
        roles: ['staff' as const, 'manager' as const],
        cinemaIds: [cinemaA, cinemaB],
        roleAssignments: [
          { role: 'staff' as const, cinemaId: cinemaA },
          { role: 'manager' as const, cinemaId: cinemaB },
        ],
        ownerRef: `user:${randomUUID()}` as const,
      };

      expect(() => assertCinemaScope(dualRoleAuth, cinemaA, ['manager', 'admin'])).toThrow(
        AppError,
      );
      try {
        assertCinemaScope(dualRoleAuth, cinemaA, ['manager', 'admin']);
      } catch (err) {
        expect((err as AppError).statusCode).toBe(403);
      }
      expect(() => assertCinemaScope(dualRoleAuth, cinemaB, ['manager', 'admin'])).not.toThrow();
      // Backward compatibility when allowedRoles is omitted
      expect(() => assertCinemaScope(dualRoleAuth, cinemaA)).not.toThrow();
      // Explicit allowedRoles=['manager'] rejects global admin when 'admin' is omitted
      const adminOnlyAuth = {
        type: 'user' as const,
        userId: randomUUID(),
        email: 'admin@cinema.test',
        roles: ['admin' as const],
        cinemaIds: [],
        roleAssignments: [{ role: 'admin' as const, cinemaId: null }],
        ownerRef: `user:${randomUUID()}` as const,
      };
      expect(() => assertCinemaScope(adminOnlyAuth, cinemaA, ['manager'])).toThrow(AppError);
      expect(() => assertCinemaScope(adminOnlyAuth, cinemaA, [])).toThrow(AppError);
    });
  });
});

describe('M0 Foundation — Real PostgreSQL 17 Integration Tests (Disposable Container)', () => {
  let container: DisposablePg17Container | undefined;
  let adminClient: Client | undefined;
  let testDb: Knex | undefined;
  let testDbName = '';
  let testDbUrl = '';
  const previousDatabaseUrl = process.env.DATABASE_URL;

  const customerUserId = '11111111-1111-4111-8111-111111111101';
  const staffUserId = '11111111-1111-4111-8111-111111111102';
  const managerUserId = '11111111-1111-4111-8111-111111111103';
  const adminUserId = '11111111-1111-4111-8111-111111111104';
  const lockedUserId = '11111111-1111-4111-8111-111111111105';
  const dualRoleUserId = '11111111-1111-4111-8111-111111111106';

  beforeAll(async () => {
    container = await startDisposablePg17();
    expect(container.port).not.toBe(5432);
    expect(container.containerName).not.toBe('cinema-postgres');

    testDbName = `m0_foundation_${Date.now()}`;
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
  }, 90_000);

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

  it('runs all core migrations up -> down -> up, verifies payload_hash, and runs all 3 seeds idempotently', async () => {
    const db = testDb!;
    await db.migrate.latest();

    const applied = await db('core.knex_migrations')
      .select<{ name: string }[]>('name')
      .orderBy('id', 'asc');
    expect(applied).toHaveLength(coreMigrationCount);
    expect(applied[23]?.name).toBe('20261128120000_add_seat_hold_idempotency_hash.ts');

    const payloadHashCol = await db('information_schema.columns')
      .select<{ data_type: string; character_maximum_length: number; is_nullable: string }>(
        'data_type',
        'character_maximum_length',
        'is_nullable',
      )
      .where({
        table_schema: 'core',
        table_name: 'seat_hold_groups',
        column_name: 'payload_hash',
      })
      .first();
    expect(payloadHashCol).toEqual({
      data_type: 'character varying',
      character_maximum_length: 64,
      is_nullable: 'YES',
    });

    // Roll back the complete migration set before re-applying it.
    for (let i = 0; i < coreMigrationCount; i += 1) {
      await db.migrate.down();
    }

    const remainingTables = await db('information_schema.tables')
      .select<{ table_name: string }[]>('table_name')
      .where('table_schema', 'core')
      .whereNotIn('table_name', ['knex_migrations', 'knex_migrations_lock']);
    expect(remainingTables).toHaveLength(0);

    await db.migrate.latest();
    const reapplied = await db('core.knex_migrations').select<{ name: string }[]>('name');
    expect(reapplied).toHaveLength(coreMigrationCount);

    // Run all 3 seeds twice (verifying idempotency and seeded counts)
    await db.seed.run();
    await db.seed.run();

    const [
      rolesCount,
      moviesCount,
      cinemasCount,
      auditoriumsCount,
      seatPairsCount,
      seatsCount,
      concessionsCount,
    ] = await Promise.all([
      db('core.roles').count<{ count: string }[]>('id as count'),
      db('core.movies').count<{ count: string }[]>('id as count'),
      db('core.cinemas').count<{ count: string }[]>('id as count'),
      db('core.auditoriums').count<{ count: string }[]>('id as count'),
      db('core.seat_pairs').count<{ count: string }[]>('id as count'),
      db('core.seats').count<{ count: string }[]>('id as count'),
      db('core.concessions').count<{ count: string }[]>('id as count'),
    ]);

    expect(Number(rolesCount[0]?.count)).toBe(4);
    expect(Number(moviesCount[0]?.count)).toBe(5);
    expect(Number(cinemasCount[0]?.count)).toBe(3);
    expect(Number(auditoriumsCount[0]?.count)).toBe(4);
    expect(Number(seatPairsCount[0]?.count)).toBe(3);
    expect(Number(seatsCount[0]?.count)).toBe(80);
    expect(Number(concessionsCount[0]?.count)).toBe(5);
  }, 90_000);

  it('commits and rolls back atomically via withTransaction on real PostgreSQL 17', async () => {
    await closeDb();
    process.env.DATABASE_URL = testDbUrl;

    const committedMovieId = randomUUID();
    const rolledBackMovieId = randomUUID();

    await withTransaction(async (trx) => {
      await trx('core.movies').insert({
        id: committedMovieId,
        title: 'M0 Tx Committed Movie',
        duration_min: 110,
        status: 'active',
      });
    });

    const committedRow = await getDb()('core.movies').where('id', committedMovieId).first();
    expect(committedRow?.title).toBe('M0 Tx Committed Movie');

    await expect(
      withTransaction(async (trx) => {
        await trx('core.movies').insert({
          id: rolledBackMovieId,
          title: 'M0 Tx Rolled Back Movie',
          duration_min: 95,
          status: 'active',
        });
        throw new Error('Force rollback');
      }),
    ).rejects.toThrow('Force rollback');

    const rolledBackRow = await getDb()('core.movies').where('id', rolledBackMovieId).first();
    expect(rolledBackRow).toBeUndefined();
  });

  it('maps real PostgreSQL 17 errors (23P01, 23505, 23503, 23514) to non-leaky AppErrors', async () => {
    const db = getDb();

    const [showtime] = await db('core.showtimes')
      .insert({
        movie_id: MOVIE_IDS.mai,
        cinema_id: CINEMA_IDS.hcm_q1,
        auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
        starts_at: '2026-12-01T10:00:00Z',
        ends_at: '2026-12-01T12:15:00Z',
        format: '2D',
        state: 'on_sale',
      })
      .returning<{ id: string }[]>('id');
    const showtimeId = showtime!.id;

    // 23P01: showtime_no_room_overlap (within 15-min buffer)
    let overlapErr: unknown;
    try {
      await db('core.showtimes').insert({
        movie_id: MOVIE_IDS.mai,
        cinema_id: CINEMA_IDS.hcm_q1,
        auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
        starts_at: '2026-12-01T12:20:00Z',
        ends_at: '2026-12-01T14:30:00Z',
        format: '2D',
        state: 'on_sale',
      });
    } catch (err) {
      overlapErr = err;
    }
    const mappedOverlap = mapPgError(overlapErr);
    expect(mappedOverlap?.statusCode).toBe(409);
    expect(mappedOverlap?.code).toBe('SHOWTIME_OVERLAP');

    // 23505: uq_ticket_prices_showtime_seat_type
    await db('core.ticket_prices').insert({
      showtime_id: showtimeId,
      seat_type: 'standard',
      amount_vnd: 90000,
    });
    let dupPriceErr: unknown;
    try {
      await db('core.ticket_prices').insert({
        showtime_id: showtimeId,
        seat_type: 'standard',
        amount_vnd: 95000,
      });
    } catch (err) {
      dupPriceErr = err;
    }
    const mappedDupPrice = mapPgError(dupPriceErr);
    expect(mappedDupPrice?.statusCode).toBe(409);
    expect(mappedDupPrice?.code).toBe('PRICE_ALREADY_EXISTS');

    // 23503: foreign key violation
    let fkErr: unknown;
    try {
      await db('core.showtimes').insert({
        movie_id: randomUUID(),
        cinema_id: CINEMA_IDS.hcm_q1,
        auditorium_id: AUDITORIUM_IDS.hcm_q1_room2,
        starts_at: '2026-12-01T15:00:00Z',
        ends_at: '2026-12-01T17:00:00Z',
        format: '2D',
        state: 'draft',
      });
    } catch (err) {
      fkErr = err;
    }
    const mappedFk = mapPgError(fkErr);
    expect(mappedFk?.statusCode).toBe(409);
    expect(mappedFk?.code).toBe('REFERENCE_CONFLICT');

    // 23514: check constraint violation (negative price)
    let checkErr: unknown;
    try {
      await db('core.ticket_prices').insert({
        showtime_id: showtimeId,
        seat_type: 'vip',
        amount_vnd: -100,
      });
    } catch (err) {
      checkErr = err;
    }
    const mappedCheck = mapPgError(checkErr);
    expect(mappedCheck?.statusCode).toBe(422);
    expect(mappedCheck?.code).toBe('CHECK_CONSTRAINT_VIOLATION');
  });

  it('authenticates active users from core.users + core.user_roles, enforces cinema scope, and ignores JWT role claims', async () => {
    await closeDb();
    process.env.DATABASE_URL = testDbUrl;
    const db = getDb();

    await db('core.users').insert([
      {
        id: customerUserId,
        email: 'customer.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Customer',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
      {
        id: staffUserId,
        email: 'staff.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Staff Q1',
        status: 'active',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: managerUserId,
        email: 'manager.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Manager Q7',
        status: 'active',
        role_id: ROLE_IDS.customer,
      },
      {
        id: adminUserId,
        email: 'admin.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Admin',
        status: 'active',
        role_id: ROLE_IDS.admin,
      },
      {
        id: lockedUserId,
        email: 'locked.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Locked',
        status: 'locked',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: dualRoleUserId,
        email: 'dual.m0@cinema.test',
        password_hash: 'hashed-pw',
        full_name: 'M0 Dual Role',
        status: 'active',
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
    ]);

    await db('core.user_roles').insert([
      {
        user_id: customerUserId,
        role_id: ROLE_IDS.customer,
        cinema_id: null,
      },
      {
        user_id: staffUserId,
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        user_id: managerUserId,
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
      {
        user_id: adminUserId,
        role_id: ROLE_IDS.admin,
        cinema_id: null,
      },
      {
        user_id: dualRoleUserId,
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
    ]);

    const app = buildTestExpressApp();
    const exp = Math.floor(Date.now() / 1000) + 600;

    // Customer token includes forged roles=['admin'] claim — requireAuth MUST ignore JWT role claims
    const customerToken = signTestUserJwt({
      sub: customerUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
      roles: ['admin'],
    });
    const staffToken = signTestUserJwt({
      sub: staffUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
    });
    const managerToken = signTestUserJwt({
      sub: managerUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
    });
    const adminToken = signTestUserJwt({
      sub: adminUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
    });
    const lockedToken = signTestUserJwt({
      sub: lockedUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
    });
    const dualRoleToken = signTestUserJwt({
      sub: dualRoleUserId,
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      exp,
    });

    const customerMe = await request(app)
      .get('/user-only')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(customerMe.status).toBe(200);
    expect(customerMe.body.data.auth.roles).toEqual(['customer']);
    expect(customerMe.body.data.auth.ownerRef).toBe(`user:${customerUserId}`);

    // Forged JWT admin claim must still get 403 on admin and staff routes
    expect(
      (await request(app).post('/admin-only').set('Authorization', `Bearer ${customerToken}`))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/cinemas/${CINEMA_IDS.hcm_q1}/staff-action`)
          .set('Authorization', `Bearer ${customerToken}`)
      ).status,
    ).toBe(403);

    // Staff scoped to HCM Q1: allowed on Q1, forbidden on Q7
    expect(
      (
        await request(app)
          .post(`/cinemas/${CINEMA_IDS.hcm_q1}/staff-action`)
          .set('Authorization', `Bearer ${staffToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/cinemas/${CINEMA_IDS.hcm_q7}/staff-action`)
          .set('Authorization', `Bearer ${staffToken}`)
      ).status,
    ).toBe(403);

    // Manager scoped via core.user_roles to HCM Q7: allowed on Q7, forbidden on Q1
    expect(
      (
        await request(app)
          .post(`/showtime-scope-check/${CINEMA_IDS.hcm_q7}`)
          .set('Authorization', `Bearer ${managerToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/showtime-scope-check/${CINEMA_IDS.hcm_q1}`)
          .set('Authorization', `Bearer ${managerToken}`)
      ).status,
    ).toBe(403);

    // Admin has global access across all cinemas
    expect(
      (
        await request(app)
          .post(`/cinemas/${CINEMA_IDS.hcm_q1}/staff-action`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/cinemas/${CINEMA_IDS.hcm_q7}/staff-action`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(200);
    expect(
      (await request(app).post('/admin-only').set('Authorization', `Bearer ${adminToken}`)).status,
    ).toBe(200);
    // Admin without 'customer' role must still be rejected on customer-only route (fail closed)
    expect(
      (await request(app).post('/customer-only').set('Authorization', `Bearer ${adminToken}`))
        .status,
    ).toBe(403);

    // Locked user must be rejected with 401
    expect(
      (await request(app).get('/user-only').set('Authorization', `Bearer ${lockedToken}`)).status,
    ).toBe(401);

    // Dual-role (staff@hcm_q1 + manager@hcm_q7) must be rejected (403) on manager-only resource for hcm_q1
    const dualRoleQ1Res = await request(app)
      .post('/manager-resource-check')
      .set('Authorization', `Bearer ${dualRoleToken}`)
      .set('x-resolved-cinema-id', CINEMA_IDS.hcm_q1);
    expect(dualRoleQ1Res.status).toBe(403);

    const dualRoleQ7Res = await request(app)
      .post('/manager-resource-check')
      .set('Authorization', `Bearer ${dualRoleToken}`)
      .set('x-resolved-cinema-id', CINEMA_IDS.hcm_q7);
    expect(dualRoleQ7Res.status).toBe(200);

    // Duplicate ?cinemaId=A&cinemaId=B array query params must fail closed with 400
    const dupQueryRes = await request(app)
      .get(`/scoped-query-check?cinemaId=${CINEMA_IDS.hcm_q1}&cinemaId=${CINEMA_IDS.hcm_q7}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(dupQueryRes.status).toBe(400);
    expect(dupQueryRes.body.error.code).toBe('VALIDATION_ERROR');

    // Single valid cinemaId query param succeeds for matching staff, rejects mismatched cinema with 403
    const okQueryRes = await request(app)
      .get(`/scoped-query-check?cinemaId=${CINEMA_IDS.hcm_q1}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(okQueryRes.status).toBe(200);

    const wrongQueryRes = await request(app)
      .get(`/scoped-query-check?cinemaId=${CINEMA_IDS.hcm_q7}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(wrongQueryRes.status).toBe(403);

    // Non-string body.cinemaId must fail closed with 400
    const arrayBodyRes = await request(app)
      .post('/scoped-body-check')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ cinemaId: [CINEMA_IDS.hcm_q1, CINEMA_IDS.hcm_q7] });
    expect(arrayBodyRes.status).toBe(400);
    expect(arrayBodyRes.body.error.code).toBe('VALIDATION_ERROR');
  });
});
