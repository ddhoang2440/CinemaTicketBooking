import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const authServiceMock = vi.hoisted(() => ({
  registerUser: vi.fn(),
  verifyEmail: vi.fn(),
  resendVerificationEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  loginUser: vi.fn(),
  loginWithGoogle: vi.fn(),
  refreshSession: vi.fn(),
  revokeRefreshSession: vi.fn(),
}));

vi.mock('../src/modules/auth/auth.service.js', () => authServiceMock);

import { createApp } from '../src/app.js';

describe('ID-02: Auth Contract Tests', () => {
  const app = createApp();
  app.set('trust proxy', 'loopback');
  const testUser = {
    email: 'test@example.com',
    password: 'Password123!',
    fullName: 'Test User',
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('rate limits repeated authentication requests', async () => {
    const rateLimitApp = createApp();
    rateLimitApp.set('trust proxy', 'loopback');

    for (let requestNumber = 0; requestNumber < 10; requestNumber += 1) {
      const response = await request(rateLimitApp)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '192.0.2.55')
        .send({});
      expect(response.status).toBe(422);
    }

    const limitedResponse = await request(rateLimitApp)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '192.0.2.55')
      .send({});

    expect(limitedResponse.status).toBe(429);
    expect(limitedResponse.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('rate limits repeated Google authentication requests', async () => {
    const rateLimitApp = createApp();
    rateLimitApp.set('trust proxy', 'loopback');

    for (let requestNumber = 0; requestNumber < 10; requestNumber += 1) {
      const response = await request(rateLimitApp)
        .post('/api/v1/auth/google')
        .set('X-Forwarded-For', '192.0.2.75')
        .send({});
      expect(response.status).toBe(422);
    }

    const limitedResponse = await request(rateLimitApp)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', '192.0.2.75')
      .send({});

    expect(limitedResponse.status).toBe(429);
    expect(limitedResponse.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(authServiceMock.loginWithGoogle).not.toHaveBeenCalled();
  });

  it('registers a pending user and returns the standard envelope', async () => {
    authServiceMock.registerUser.mockResolvedValue({
      id: 'user-id',
      email: testUser.email,
    });

    const response = await request(app).post('/api/v1/auth/register').send(testUser);

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({
      id: 'user-id',
      email: testUser.email,
      status: 'pending',
    });
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it('verifies an email using the submitted six-digit code', async () => {
    const response = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ verificationCode: '083921' });

    expect(response.status).toBe(200);
    expect(authServiceMock.verifyEmail).toHaveBeenCalledWith('083921');
  });

  it('rejects verification codes that are not exactly six digits', async () => {
    const response = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ verificationCode: '83921' });

    expect(response.status).toBe(422);
    expect(authServiceMock.verifyEmail).not.toHaveBeenCalled();
  });

  it('resends verification without disclosing whether the email needs verification', async () => {
    const response = await request(app)
      .post('/api/v1/auth/resend-verification')
      .set('X-Forwarded-For', '192.0.2.61')
      .send({ email: testUser.email });

    expect(response.status).toBe(200);
    expect(response.body.data.message).toMatch(/Nếu tài khoản cần xác thực tồn tại/);
    expect(authServiceMock.resendVerificationEmail).toHaveBeenCalledWith(testUser.email);
  });

  it('requests a password reset without disclosing whether the email exists', async () => {
    const response = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('X-Forwarded-For', '192.0.2.62')
      .send({ email: testUser.email });

    expect(response.status).toBe(200);
    expect(response.body.data.message).toMatch(/Nếu tài khoản tồn tại/);
    expect(authServiceMock.requestPasswordReset).toHaveBeenCalledWith(testUser.email);
  });

  it('resets the password using a token and rejects malformed payloads', async () => {
    const response = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('X-Forwarded-For', '192.0.2.63')
      .send({ token: 'a'.repeat(43), password: 'NewStrongPassword123' });

    expect(response.status).toBe(200);
    expect(authServiceMock.resetPassword).toHaveBeenCalledWith(
      'a'.repeat(43),
      'NewStrongPassword123',
    );

    const invalid = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('X-Forwarded-For', '192.0.2.64')
      .send({ token: 'short', password: 'weak' });
    expect(invalid.status).toBe(422);
  });

  it('sets the refresh token only in a secure, strict, HttpOnly cookie on login', async () => {
    authServiceMock.loginUser.mockResolvedValue({
      accessToken: 'access-token',
      rawRefreshToken: 'refresh-token',
      user: { id: 'user-id', email: testUser.email, role: 'customer' },
    });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    const cookie = response.headers['set-cookie']?.[0] ?? '';

    expect(response.status).toBe(200);
    expect(response.body.data.expiresInSeconds).toBe(900);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data).not.toHaveProperty('refreshToken');
  });

  it('accepts a verified Google ID token and keeps the refresh token in a secure cookie', async () => {
    authServiceMock.loginWithGoogle.mockResolvedValue({
      accessToken: 'google-access-token',
      rawRefreshToken: 'google-refresh-token',
      user: { id: 'google-user-id', email: 'google@example.com', role: 'customer' },
    });

    const response = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', '192.0.2.71')
      .send({ idToken: 'header.payload.signature' });
    const cookie = response.headers['set-cookie']?.[0] ?? '';

    expect(response.status).toBe(200);
    expect(authServiceMock.loginWithGoogle).toHaveBeenCalledWith('header.payload.signature');
    expect(response.body.data.user.email).toBe('google@example.com');
    expect(response.body.data).not.toHaveProperty('refreshToken');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('rejects malformed, injected, and XSS login input without forwarding it to authentication', async () => {
    const injection = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '192.0.2.72')
      .send({ email: "' OR 1=1 --", password: 'anything' });
    const xss = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', '192.0.2.73')
      .send({ idToken: '<script>alert(1)</script>' });

    expect(injection.status).toBe(422);
    expect(xss.status).toBe(422);
    expect(xss.headers['content-type']).toContain('application/json');
    expect(xss.text).not.toContain('<script>');
    expect(authServiceMock.loginUser).not.toHaveBeenCalled();
    expect(authServiceMock.loginWithGoogle).not.toHaveBeenCalled();
  });

  it('allows CORS only for the configured web origin', async () => {
    const allowed = await request(app)
      .options('/api/v1/auth/google')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    const denied = await request(app)
      .options('/api/v1/auth/google')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    expect(denied.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(denied.headers['access-control-allow-origin']).not.toBe('https://attacker.example');
  });

  it('rotates refresh cookies and rejects refresh without a cookie', async () => {
    authServiceMock.refreshSession.mockResolvedValue({
      accessToken: 'new-access-token',
      rawRefreshToken: 'new-refresh-token',
    });

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', 'cinema_refresh=old-refresh-token');

    expect(response.status).toBe(200);
    expect(authServiceMock.refreshSession).toHaveBeenCalledWith('old-refresh-token');
    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('new-refresh-token');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(response.body.data).not.toHaveProperty('refreshToken');

    const missingCookieResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173');
    expect(missingCookieResponse.status).toBe(401);
    expect(missingCookieResponse.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('revokes the refresh session and clears the cookie on logout', async () => {
    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', 'cinema_refresh=refresh-token');

    expect(response.status).toBe(200);
    expect(authServiceMock.revokeRefreshSession).toHaveBeenCalledWith('refresh-token');
    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('cinema_refresh=;');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('rejects cross-origin cookie requests before consuming the refresh token', async () => {
    const missingOriginResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'cinema_refresh=refresh-token');
    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://attacker.example')
      .set('Cookie', 'cinema_refresh=refresh-token');

    expect(missingOriginResponse.status).toBe(403);
    expect(missingOriginResponse.body.error.code).toBe('CSRF_VALIDATION_FAILED');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_VALIDATION_FAILED');
    expect(authServiceMock.refreshSession).not.toHaveBeenCalled();
  });
});
