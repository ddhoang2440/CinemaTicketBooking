import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/common/utils/jwt.util.js';

describe('GET /api/v1/users/me', () => {
  it('rejects requests without a valid customer access token', async () => {
    const response = await request(createApp()).get('/api/v1/users/me');

    expect(response.status).toBe(401);
  });

  it('returns the authenticated user context for a valid access token', async () => {
    const token = signAccessToken({ userId: 'user-123', role: 'customer' });

    const response = await request(createApp())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual({ id: 'user-123', role: 'customer' });
    expect(response.body.meta.requestId).toBeTruthy();
  });
});
