import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/common/utils/jwt.util.js';

const databaseMocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('../src/config/database.js', () => ({ getDb: databaseMocks.getDb }));

describe('GET /api/v1/users/me', () => {
  it('rejects requests without a valid customer access token', async () => {
    const response = await request(createApp()).get('/api/v1/users/me');

    expect(response.status).toBe(401);
  });

  it('returns the current profile and verification state for a valid access token', async () => {
    const user = {
      id: 'user-123',
      email: 'person@example.com',
      full_name: 'Nguyen An',
      is_verified: true,
    };
    const query = {
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      first: vi.fn().mockResolvedValue(user),
    };
    databaseMocks.getDb.mockReturnValue(() => query);
    const token = signAccessToken({ userId: 'user-123', role: 'customer' });

    const response = await request(createApp())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      isVerified: true,
      role: 'customer',
      cinemaId: null,
    });
    expect(response.body.meta.requestId).toBeTruthy();
  });
});

describe('PATCH /api/v1/users/me', () => {
  it('updates only the authenticated user name and returns the saved profile', async () => {
    const user = {
      id: 'user-123',
      email: 'person@example.com',
      full_name: 'Nguyen An',
      is_verified: true,
    };
    const query = {
      where: vi.fn().mockReturnThis(),
      update: vi.fn().mockResolvedValue([user]),
    };
    databaseMocks.getDb.mockReturnValue(() => query);
    const token = signAccessToken({ userId: user.id, role: 'customer' });

    const response = await request(createApp())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Nguyen An' });

    expect(response.status).toBe(200);
    expect(query.where).toHaveBeenCalledWith({ id: user.id });
    expect(query.update).toHaveBeenCalledWith(
      expect.objectContaining({ full_name: 'Nguyen An' }),
      ['id', 'email', 'full_name', 'is_verified'],
    );
    expect(response.body.data).toMatchObject({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      isVerified: true,
      role: 'customer',
    });
  });

  it('rejects whitespace-only names and unexpected profile fields', async () => {
    const token = signAccessToken({ userId: 'user-123', role: 'customer' });
    const route = request(createApp())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`);

    const emptyName = await route.send({ fullName: '   ' });
    const unexpectedField = await request(createApp())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Nguyen An', phone: '0901234567' });

    expect(emptyName.status).toBe(422);
    expect(unexpectedField.status).toBe(422);
  });
});
