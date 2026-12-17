import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getDbMock, verifyIdTokenMock, state } = vi.hoisted(() => {
  process.env.GOOGLE_CLIENT_ID = 'cinema-test-client-id';
  return {
    getDbMock: vi.fn(),
    verifyIdTokenMock: vi.fn(),
    state: {
      users: [] as Array<Record<string, unknown>>,
      roles: [{ id: 'customer-role-id', code: 'customer' }],
      user_roles: [] as Array<Record<string, unknown>>,
      refresh_sessions: [] as Array<Record<string, unknown>>,
    },
  };
});

vi.mock('../src/config/database.js', () => ({ getDb: getDbMock }));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = verifyIdTokenMock;
  },
}));

import { hashToken } from '../src/common/utils/hash.util.js';
import { parseEnv } from '../src/config/env.js';
import { loginWithGoogle } from '../src/modules/auth/auth.service.js';

class FakeQuery {
  private readonly filters = new Map<string, unknown>();
  private emailFilter: string | undefined;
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

  whereRaw(_query: string, bindings: unknown[]): this {
    this.emailFilter = String(bindings[0]);
    return this;
  }

  forUpdate(): this {
    return this;
  }

  join(): this {
    return this;
  }

  select(): this {
    return this;
  }

  returning(): this {
    return this;
  }

  async first(): Promise<Record<string, unknown> | undefined> {
    if (this.table === 'user_roles') {
      const assignment = this.matchingRows()[0];
      return assignment ? { code: 'customer' } : undefined;
    }
    return this.matchingRows()[0];
  }

  insert(values: Record<string, unknown>): this {
    if (this.table === 'users') {
      const row = { id: `google-user-${state.users.length + 1}`, ...values };
      state.users.push(row);
      this.insertedRows = [row];
    } else if (this.table === 'user_roles') {
      state.user_roles.push(values);
      this.insertedRows = [values];
    } else if (this.table === 'refresh_sessions') {
      const row = { id: `refresh-${state.refresh_sessions.length + 1}`, ...values };
      state.refresh_sessions.push(row);
      this.insertedRows = [row];
    }
    return this;
  }

  async update(values: Record<string, unknown>): Promise<number> {
    const rows = this.matchingRows();
    rows.forEach((row) => Object.assign(row, values));
    return rows.length;
  }

  then<TResult1 = Array<Record<string, unknown>>, TResult2 = never>(
    onfulfilled?:
      ((value: Array<Record<string, unknown>>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.insertedRows).then(onfulfilled, onrejected);
  }

  private matchingRows(): Array<Record<string, unknown>> {
    const rows = state[this.table as keyof typeof state] as Array<Record<string, unknown>>;
    return rows.filter((row) => {
      if (this.emailFilter && String(row.email).toLowerCase() !== this.emailFilter) {
        return false;
      }
      return [...this.filters].every(([key, value]) => row[key] === value);
    });
  }
}

interface FakeDatabase {
  (table: string): FakeQuery;
  transaction<T>(callback: (trx: FakeDatabase) => Promise<T>): Promise<T>;
}

function createDatabase(): FakeDatabase {
  const db = ((table: string) => new FakeQuery(table)) as FakeDatabase;
  db.transaction = async <T>(callback: (trx: FakeDatabase) => Promise<T>) => callback(db);
  return db;
}

function googlePayload(overrides: Record<string, unknown> = {}) {
  return {
    sub: 'google-sub-123',
    email: 'Google.User@example.com',
    email_verified: true,
    name: 'Google User',
    ...overrides,
  };
}

describe('Google authentication', () => {
  beforeEach(() => {
    state.users.length = 0;
    state.user_roles.length = 0;
    state.refresh_sessions.length = 0;
    verifyIdTokenMock.mockReset();
    getDbMock.mockReturnValue(createDatabase());
  });

  it('accepts a blank optional client ID so Google login can remain disabled', () => {
    expect(parseEnv({ NODE_ENV: 'test', GOOGLE_CLIENT_ID: '' }).GOOGLE_CLIENT_ID).toBe('');
  });

  it('verifies audience, creates a verified customer, and issues a hashed refresh session', async () => {
    verifyIdTokenMock.mockResolvedValue({ getPayload: () => googlePayload() });

    const result = await loginWithGoogle('google-id-token');

    expect(verifyIdTokenMock).toHaveBeenCalledWith({
      idToken: 'google-id-token',
      audience: 'cinema-test-client-id',
    });
    expect(result.user).toEqual({
      id: 'google-user-1',
      email: 'google.user@example.com',
      role: 'customer',
    });
    expect(state.users[0]).toMatchObject({
      google_sub: 'google-sub-123',
      status: 'active',
      is_verified: true,
      full_name: 'Google User',
    });
    expect(state.users[0]?.password_hash).not.toBe('google-id-token');
    expect(state.user_roles).toEqual([{ user_id: 'google-user-1', role_id: 'customer-role-id' }]);
    expect(state.refresh_sessions[0]?.token_hash).toBe(hashToken(result.rawRefreshToken));
    expect(state.refresh_sessions[0]?.token_hash).not.toBe(result.rawRefreshToken);

    const repeatedLogin = await loginWithGoogle('google-id-token');
    expect(repeatedLogin.user.id).toBe(result.user.id);
    expect(state.users).toHaveLength(1);
    expect(state.user_roles).toHaveLength(1);
    expect(state.refresh_sessions).toHaveLength(2);
  });

  it('rejects invalid and unverified Google credentials without exposing provider errors', async () => {
    verifyIdTokenMock.mockRejectedValue(new Error('provider response included token data'));
    await expect(loginWithGoogle('not-a-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Google ID token không hợp lệ hoặc đã hết hạn',
    });

    verifyIdTokenMock.mockResolvedValue({
      getPayload: () => googlePayload({ email_verified: false }),
    });
    await expect(loginWithGoogle('unverified-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
    });
    expect(state.users).toHaveLength(0);
    expect(state.refresh_sessions).toHaveLength(0);
  });

  it('links an existing verified-email account but refuses a conflicting Google identity', async () => {
    state.users.push({
      id: 'existing-user',
      email: 'google.user@example.com',
      status: 'active',
      is_verified: true,
      google_sub: null,
      cinema_id: null,
    });
    state.user_roles.push({ user_id: 'existing-user', role_id: 'customer-role-id' });
    verifyIdTokenMock.mockResolvedValue({ getPayload: () => googlePayload() });

    const linked = await loginWithGoogle('google-id-token');
    expect(linked.user.id).toBe('existing-user');
    expect(state.users[0]?.google_sub).toBe('google-sub-123');
    expect(state.users).toHaveLength(1);

    verifyIdTokenMock.mockResolvedValue({
      getPayload: () => googlePayload({ sub: 'different-google-sub' }),
    });
    await expect(loginWithGoogle('conflicting-token')).rejects.toMatchObject({
      statusCode: 409,
      code: 'GOOGLE_ACCOUNT_CONFLICT',
    });
    expect(state.users).toHaveLength(1);
  });
});
