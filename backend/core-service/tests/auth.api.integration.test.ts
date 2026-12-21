import 'dotenv/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import knexFactory, { type Knex } from 'knex';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { seed as seedRoles } from '../db/seeds/00_roles.js';
import { env } from '../src/config/env.js';
import { hashVerificationCode } from '../src/common/utils/hash.util.js';

const googleAuthMock = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
}));

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = googleAuthMock.verifyIdToken;
  },
}));

const adminUrl =
  process.env.AUTH_TEST_DATABASE_URL ??
  process.env.BO01_TEST_DATABASE_URL ??
  process.env.SH01_TEST_DATABASE_URL;

const coreServiceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(coreServiceDir, 'db', 'migrations');
const initSql = path.resolve(
  coreServiceDir,
  '../../infrastructure/docker/postgres/init/01-init-schemas.sql',
);
const cookieName = process.env.REFRESH_COOKIE_NAME ?? 'cinema_refresh';
const webOrigin = new URL(process.env.WEB_ORIGIN ?? 'http://localhost:5173').origin;
const googleClientId = 'auth-integration-client-id';

interface NotificationRequestBody {
  templateCode: string;
  recipientEmail: string;
  payload: {
    name?: string;
    verificationCode?: string;
    resetUrl?: string;
  };
}

interface AccessTokenClaims {
  userId: string;
  role: string;
  iat: number;
  exp: number;
}

function urlForDatabase(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function createEmail(): string {
  return `auth_${randomUUID()}@example.com`;
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function getRefreshCookiePair(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : typeof header === 'string' ? [header] : [];
  const cookie = cookies.find(
    (value): value is string => typeof value === 'string' && value.startsWith(`${cookieName}=`),
  );
  const pair = cookie?.split(';', 1)[0];
  if (!pair) {
    throw new Error('Expected the API to set a refresh cookie');
  }
  return pair;
}

function getRefreshToken(cookiePair: string): string {
  const prefix = `${cookieName}=`;
  if (!cookiePair.startsWith(prefix)) {
    throw new Error('Unexpected refresh cookie name');
  }
  return cookiePair.slice(prefix.length);
}

describe.skipIf(!adminUrl)('Auth API integration with real PostgreSQL', () => {
  const databaseName = `auth_api_${randomBytes(6).toString('hex')}`;
  const originalEnvironment = {
    DATABASE_URL: process.env.DATABASE_URL,
    DB_SCHEMA: process.env.DB_SCHEMA,
    NODE_ENV: process.env.NODE_ENV,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  };

  let admin: pg.Client | undefined;
  let adminConnected = false;
  let databaseCreated = false;
  let testDb: Knex | undefined;
  let app: Express;
  let closeAppDb: (() => Promise<void>) | undefined;
  let verifyAccessToken: ((token: string) => AccessTokenClaims) | undefined;
  let nextTestIp = 10;
  let notificationRequestBody: NotificationRequestBody | undefined;
  let verificationCode: string | undefined;

  function post(pathname: string) {
    const ip = `198.51.100.${nextTestIp}`;
    nextTestIp += 1;
    return request(app).post(pathname).set('X-Forwarded-For', ip);
  }

  function stubNotificationRequest(): void {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (!String(input).endsWith('/internal/notifications/send')) {
        throw new Error('Unexpected outbound request in auth API integration test');
      }

      const body = JSON.parse(String(init?.body)) as NotificationRequestBody;
      notificationRequestBody = body;
      verificationCode = body.payload.verificationCode;

      return new Response(null, { status: 202 });
    });
  }

  async function registerAndVerify(email: string): Promise<void> {
    const registration = await post('/api/v1/auth/register').send({
      email,
      password: 'StrongPassword123',
      fullName: 'Integration Customer',
    });
    expect(registration.status).toBe(201);
    expect(verificationCode).toMatch(/^\d{6}$/);

    const verifyResponse = await post('/api/v1/auth/verify-email').send({
      verificationCode,
    });
    expect(verifyResponse.status).toBe(200);
    const verifiedUser = await testDb!('users').where({ email }).first();
    expect(verifiedUser.status).toBe('active');
    expect(verifiedUser.is_verified).toBe(true);
  }

  async function login(email: string) {
    return post('/api/v1/auth/login').send({
      email,
      password: 'StrongPassword123',
    });
  }

  beforeAll(async () => {
    if (!adminUrl) return;

    admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    adminConnected = true;
    await admin.query(`CREATE DATABASE "${databaseName}" ENCODING 'UTF8' TEMPLATE template0`);
    databaseCreated = true;

    const databaseUrl = urlForDatabase(adminUrl, databaseName);
    const initClient = new pg.Client({ connectionString: databaseUrl });
    await initClient.connect();
    try {
      await initClient.query(readFileSync(initSql, 'utf8'));
    } finally {
      await initClient.end();
    }

    testDb = knexFactory({
      client: 'pg',
      connection: databaseUrl,
      searchPath: ['core', 'public'],
      pool: { min: 1, max: 5 },
      migrations: {
        directory: migrationsDir,
        schemaName: 'core',
        tableName: 'knex_migrations',
        extension: 'ts',
        loadExtensions: ['.ts'],
      },
    });
    await testDb.migrate.latest();
    await seedRoles(testDb);

    process.env.DATABASE_URL = databaseUrl;
    process.env.DB_SCHEMA = 'core';
    process.env.NODE_ENV = 'test';
    process.env.GOOGLE_CLIENT_ID = googleClientId;
    vi.resetModules();

    const databaseModule = await import('../src/config/database.js');
    closeAppDb = databaseModule.closeDb;
    const jwtModule = await import('../src/common/utils/jwt.util.js');
    verifyAccessToken = jwtModule.verifyAccessToken;
    const appModule = await import('../src/app.js');
    app = appModule.createApp();
    app.set('trust proxy', 'loopback');
  }, 60_000);

  beforeEach(() => {
    notificationRequestBody = undefined;
    verificationCode = undefined;
    googleAuthMock.verifyIdToken.mockReset();
    stubNotificationRequest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await closeAppDb?.();
    await testDb?.destroy();

    if (admin && databaseCreated) {
      await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    }
    if (admin && adminConnected) {
      await admin.end();
    }

    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }, 30_000);

  it('registers, verifies, logs in, rotates refresh, and logs out using persisted PostgreSQL rows', async () => {
    const email = createEmail();
    const registration = await post('/api/v1/auth/register').send({
      email: email.toUpperCase(),
      password: 'StrongPassword123',
      fullName: 'Integration Customer',
    });

    expect(registration.status).toBe(201);
    expect(registration.body.data.email).toBe(email);
    expect(notificationRequestBody?.templateCode).toBe('email_verification');
    expect(notificationRequestBody?.recipientEmail).toBe(email);
    expect(verificationCode).toMatch(/^\d{6}$/);
    expect(notificationRequestBody?.payload.verificationCode).toBe(verificationCode);

    const user = await testDb!('users').where({ id: registration.body.data.id }).first();
    expect(user.status).toBe('pending');
    expect(user.password_hash).not.toBe('StrongPassword123');

    const verification = await testDb!('email_verifications').where({ user_id: user.id }).first();
    expect(verification.token_hash).toBe(hashVerificationCode(verificationCode!, env.JWT_SECRET));
    expect(verification.token_hash).not.toBe(verificationCode);
    const verificationTtlMs = new Date(verification.expires_at).getTime() - Date.now();
    expect(verificationTtlMs).toBeGreaterThan(14 * 60 * 1000);
    expect(verificationTtlMs).toBeLessThanOrEqual(15 * 60 * 1000);

    const verifyResponse = await post('/api/v1/auth/verify-email').send({
      verificationCode,
    });
    expect(verifyResponse.status).toBe(200);

    const repeatedVerification = await post('/api/v1/auth/verify-email').send({
      verificationCode,
    });
    expect(repeatedVerification.status).toBe(400);

    const loginResponse = await login(email);
    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.data.expiresInSeconds).toBe(900);
    expect(verifyAccessToken).toBeDefined();
    const accessClaims = verifyAccessToken!(loginResponse.body.data.accessToken);
    expect(accessClaims.userId).toBe(user.id);
    expect(accessClaims.exp - accessClaims.iat).toBe(900);

    const initialCookie = getRefreshCookiePair(loginResponse);
    expect(initialCookie).toContain(`${cookieName}=`);
    const refreshSetCookie = loginResponse.headers['set-cookie']?.[0] ?? '';
    expect(refreshSetCookie).toContain('HttpOnly');
    expect(refreshSetCookie).toContain('Secure');
    expect(refreshSetCookie).toContain('SameSite=Strict');

    const initialRefreshToken = getRefreshToken(initialCookie);
    const initialSession = await testDb!('refresh_sessions')
      .where({ token_hash: tokenHash(initialRefreshToken) })
      .first();
    expect(initialSession.user_id).toBe(user.id);

    const refreshResponse = await post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', initialCookie);
    expect(refreshResponse.status).toBe(200);
    const rotatedCookie = getRefreshCookiePair(refreshResponse);
    const rotatedSession = await testDb!('refresh_sessions')
      .where({ token_hash: tokenHash(getRefreshToken(rotatedCookie)) })
      .first();
    const initialSessionAfterRotation = await testDb!('refresh_sessions')
      .where({ id: initialSession.id })
      .first();
    expect(rotatedSession.rotated_from).toBe(initialSession.id);
    expect(initialSessionAfterRotation.is_revoked).toBe(true);

    const logoutResponse = await post('/api/v1/auth/logout')
      .set('Origin', webOrigin)
      .set('Cookie', rotatedCookie);
    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.headers['set-cookie']?.[0]).toContain(`${cookieName}=;`);

    const loggedOutRefresh = await post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', rotatedCookie);
    expect(loggedOutRefresh.status).toBe(401);
  });

  it('creates a Google customer and persists its role and hashed refresh session', async () => {
    const email = createEmail();
    const googleSub = `google-${randomUUID()}`;
    googleAuthMock.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: googleSub,
        email: email.toUpperCase(),
        email_verified: true,
        name: 'Google Integration Customer',
      }),
    });

    const response = await post('/api/v1/auth/google').send({
      idToken: 'google.header.signature',
    });

    expect(response.status).toBe(200);
    expect(googleAuthMock.verifyIdToken).toHaveBeenCalledWith({
      idToken: 'google.header.signature',
      audience: googleClientId,
    });
    expect(response.body.data.user).toMatchObject({
      email,
      role: 'customer',
    });
    expect(response.body.data.expiresInSeconds).toBe(900);

    const user = await testDb!('users').where({ id: response.body.data.user.id }).first();
    expect(user).toMatchObject({
      email,
      google_sub: googleSub,
      status: 'active',
      is_verified: true,
    });
    expect(
      await testDb!('user_roles')
        .join('roles', 'user_roles.role_id', 'roles.id')
        .where({ user_id: user.id, 'roles.code': 'customer' })
        .first(),
    ).toBeTruthy();

    const refreshCookie = getRefreshCookiePair(response);
    const refreshHeader = response.headers['set-cookie']?.[0] ?? '';
    expect(refreshHeader).toContain('HttpOnly');
    expect(refreshHeader).toContain('Secure');
    expect(refreshHeader).toContain('SameSite=Strict');
    const refreshSession = await testDb!('refresh_sessions')
      .where({ token_hash: tokenHash(getRefreshToken(refreshCookie)) })
      .first();
    expect(refreshSession.user_id).toBe(user.id);
  });

  it('links a Google identity to an existing account without creating a duplicate', async () => {
    const email = createEmail();
    await registerAndVerify(email);
    const existingUser = await testDb!('users').where({ email }).first();
    const googleSub = `google-${randomUUID()}`;
    googleAuthMock.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: googleSub,
        email,
        email_verified: true,
        name: 'Integration Customer',
      }),
    });

    const response = await post('/api/v1/auth/google').send({
      idToken: 'google.header.signature',
    });

    expect(response.status).toBe(200);
    expect(response.body.data.user.id).toBe(existingUser.id);
    expect(await testDb!('users').whereRaw('LOWER(email) = ?', [email])).toHaveLength(1);
    const linkedUser = await testDb!('users').where({ id: existingUser.id }).first();
    expect(linkedUser.google_sub).toBe(googleSub);
    expect(linkedUser.status).toBe('active');
    expect(linkedUser.is_verified).toBe(true);
  });

  it('rejects login before verification and duplicate registration using database constraints/state', async () => {
    const email = createEmail();
    const registration = await post('/api/v1/auth/register').send({
      email,
      password: 'StrongPassword123',
      fullName: 'Pending Customer',
    });
    expect(registration.status).toBe(201);

    const pendingLogin = await login(email);
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_INACTIVE');

    const duplicateRegistration = await post('/api/v1/auth/register').send({
      email: email.toUpperCase(),
      password: 'StrongPassword123',
      fullName: 'Duplicate Customer',
    });
    expect(duplicateRegistration.status).toBe(409);
    expect(duplicateRegistration.body.error.code).toBe('EMAIL_EXISTS');

    const users = await testDb!('users').whereRaw('LOWER(email) = ?', [email]);
    expect(users).toHaveLength(1);
  });

  it('resends a fresh verification code and invalidates the previous code', async () => {
    const email = createEmail();
    const registration = await post('/api/v1/auth/register').send({
      email,
      password: 'StrongPassword123',
      fullName: 'Pending Customer',
    });
    expect(registration.status).toBe(201);
    const originalCode = verificationCode;

    const resend = await post('/api/v1/auth/resend-verification').send({ email });
    expect(resend.status).toBe(200);
    expect(resend.body.data.message).toMatch(/Nếu tài khoản cần xác thực tồn tại/);
    expect(verificationCode).toMatch(/^\d{6}$/);
    expect(verificationCode).not.toBe(originalCode);

    const oldCodeResponse = await post('/api/v1/auth/verify-email').send({
      verificationCode: originalCode,
    });
    expect(oldCodeResponse.status).toBe(400);

    const newCodeResponse = await post('/api/v1/auth/verify-email').send({
      verificationCode,
    });
    expect(newCodeResponse.status).toBe(200);
  });

  it('resets passwords with a one-time email token and revokes refresh sessions', async () => {
    const email = createEmail();
    await registerAndVerify(email);
    const originalLogin = await login(email);
    expect(originalLogin.status).toBe(200);

    const resetRequest = await post('/api/v1/auth/forgot-password').send({ email });
    expect(resetRequest.status).toBe(200);
    expect(resetRequest.body.data.message).toMatch(/Nếu tài khoản tồn tại/);
    expect(notificationRequestBody?.templateCode).toBe('password_reset');
    expect(notificationRequestBody?.recipientEmail).toBe(email);

    const resetUrl = new URL(notificationRequestBody?.payload.resetUrl ?? '');
    expect(resetUrl.pathname).toBe('/reset-password');
    const resetToken = resetUrl.searchParams.get('token');
    expect(resetToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const user = await testDb!('users').where({ email }).first();
    const resetRecord = await testDb!('password_resets').where({ user_id: user.id }).first();
    expect(resetRecord.token_hash).toBe(tokenHash(resetToken!));
    expect(resetRecord.token_hash).not.toBe(resetToken);

    const reset = await post('/api/v1/auth/reset-password').send({
      token: resetToken,
      password: 'ChangedPassword456',
    });
    expect(reset.status).toBe(200);

    const activeSessions = await testDb!('refresh_sessions').where({
      user_id: user.id,
      is_revoked: false,
    });
    expect(activeSessions).toHaveLength(0);
    expect((await login(email)).status).toBe(401);
    expect(
      (
        await post('/api/v1/auth/login').send({
          email,
          password: 'ChangedPassword456',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await post('/api/v1/auth/reset-password').send({
          token: resetToken,
          password: 'AnotherPassword789',
        })
      ).status,
    ).toBe(400);
  });

  it('returns the same password-reset confirmation for unknown accounts without sending email', async () => {
    const response = await post('/api/v1/auth/forgot-password').send({
      email: createEmail(),
    });

    expect(response.status).toBe(200);
    expect(response.body.data.message).toMatch(/Nếu tài khoản tồn tại/);
    expect(notificationRequestBody).toBeUndefined();
  });

  it('rejects reuse of a rotated refresh token and revokes the token family in PostgreSQL', async () => {
    const email = createEmail();
    await registerAndVerify(email);
    const loginResponse = await login(email);
    expect(loginResponse.status).toBe(200);

    const originalCookie = getRefreshCookiePair(loginResponse);
    const originalToken = getRefreshToken(originalCookie);
    const rotation = await post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', originalCookie);
    expect(rotation.status).toBe(200);

    const rotatedCookie = getRefreshCookiePair(rotation);
    const replay = await post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', originalCookie);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    const rotatedToken = getRefreshToken(rotatedCookie);
    const originalSession = await testDb!('refresh_sessions')
      .where({ token_hash: tokenHash(originalToken) })
      .first();
    const rotatedSession = await testDb!('refresh_sessions')
      .where({ token_hash: tokenHash(rotatedToken) })
      .first();
    expect(originalSession.is_revoked).toBe(true);
    expect(rotatedSession.is_revoked).toBe(true);

    const revokedFamilyRefresh = await post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', rotatedCookie);
    expect(revokedFamilyRefresh.status).toBe(401);
  });

  it('returns validation errors without creating a user', async () => {
    const email = createEmail();
    const response = await post('/api/v1/auth/register').send({
      email,
      password: 'weak',
      fullName: 'Bad Password',
    });

    expect(response.status).toBe(422);
    const users = await testDb!('users').where({ email });
    expect(users).toHaveLength(0);
  });
});
