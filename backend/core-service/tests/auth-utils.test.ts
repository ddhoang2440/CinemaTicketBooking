import { describe, expect, it, vi } from 'vitest';
import { verifyServiceJwt } from '@cinema/shared-utils';
import { env } from '../src/config/env.js';
import { comparePassword, hashPassword, hashToken } from '../src/common/utils/hash.util.js';
import {
  signAccessToken,
  signServiceToken,
  verifyAccessToken,
} from '../src/common/utils/jwt.util.js';

describe('Auth security utilities', () => {
  it('hashes passwords with a per-password salt and verifies only the matching password', async () => {
    const firstHash = await hashPassword('a long password');
    const secondHash = await hashPassword('a long password');

    expect(firstHash).not.toBe(secondHash);
    await expect(comparePassword('a long password', firstHash)).resolves.toBe(true);
    await expect(comparePassword('wrong password', firstHash)).resolves.toBe(false);
  });

  it('stores opaque tokens as one-way hashes', () => {
    expect(hashToken('refresh-token')).not.toContain('refresh-token');
    expect(hashToken('refresh-token')).toBe(hashToken('refresh-token'));
  });

  it('signs 15-minute access JWTs and rejects tampering', () => {
    const token = signAccessToken({ userId: 'user-id', role: 'customer' });
    const claims = verifyAccessToken(token);

    expect(claims.exp - claims.iat).toBe(900);
    expect(claims.userId).toBe('user-id');
    const [header, payload, signature] = token.split('.');
    if (!header || !payload || !signature) {
      throw new Error('Expected a JWT with three segments');
    }
    const tamperedSignature = `${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`;
    expect(() => verifyAccessToken(`${header}.${payload}.${tamperedSignature}`)).toThrow();
  });

  it('rejects expired access JWTs', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const token = signAccessToken({ userId: 'user-id', role: 'customer' });
      vi.advanceTimersByTime(15 * 60 * 1000);

      expect(() => verifyAccessToken(token)).toThrow(/expired/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates a short-lived service JWT accepted by Notification Service', () => {
    const token = signServiceToken('notifications:send');
    const claims = verifyServiceJwt({
      token,
      secret: env.SERVICE_JWT_SECRET,
      expectedIssuer: env.SERVICE_JWT_ISSUER,
      expectedAudience: 'notification-service',
      requiredScope: 'notifications:send',
    });

    expect(claims.exp - claims.iat).toBe(60);
  });

  it('signs service JWTs for the exact target audience', () => {
    const token = signServiceToken('payments:read', 'payment-service');
    const claims = verifyServiceJwt({
      token,
      secret: env.SERVICE_JWT_SECRET,
      expectedIssuer: env.SERVICE_JWT_ISSUER,
      expectedAudience: 'payment-service',
      requiredScope: 'payments:read',
    });

    expect(claims.aud).toBe('payment-service');
  });
});
