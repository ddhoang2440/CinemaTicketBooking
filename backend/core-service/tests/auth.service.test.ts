import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../src/common/utils/hash.util.js';
import { verifyAccessToken } from '../src/common/utils/jwt.util.js';

const getDbMock = vi.hoisted(() => vi.fn());
vi.mock('../src/config/database.js', () => ({ getDb: getDbMock }));

import { refreshSession } from '../src/modules/auth/auth.service.js';

interface Row {
  id: string;
  [key: string]: unknown;
}

interface DatabaseState {
  refresh_sessions: Row[];
  users: Row[];
}

class FakeQueryBuilder {
  private readonly filters = new Map<string, unknown>();
  private readonly inFilters = new Map<string, unknown[]>();

  constructor(
    private readonly table: string,
    private readonly state: DatabaseState,
  ) {}

  where(keyOrFilters: string | Record<string, unknown>, value?: unknown): this {
    if (typeof keyOrFilters === 'string') {
      this.filters.set(keyOrFilters, value);
    } else {
      for (const [key, filterValue] of Object.entries(keyOrFilters)) {
        this.filters.set(key, filterValue);
      }
    }
    return this;
  }

  whereIn(key: string, values: unknown[]): this {
    this.inFilters.set(key, values);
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

  async first(): Promise<Row | undefined> {
    return this.matchingRows()[0];
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.matchingRows()).then(onfulfilled, onrejected);
  }

  async update(values: Record<string, unknown>): Promise<number> {
    const rows = this.matchingRows();
    for (const row of rows) {
      Object.assign(row, values);
    }
    return rows.length;
  }

  async insert(values: Record<string, unknown>): Promise<void> {
    this.state.refresh_sessions.push({
      id: `session-${this.state.refresh_sessions.length + 1}`,
      ...values,
    });
  }

  private matchingRows(): Row[] {
    if (this.table === 'user_roles') {
      return [{ id: 'user-role-id', code: 'customer' }];
    }

    const rows = this.state[this.table as keyof DatabaseState] ?? [];
    return rows.filter((row) => {
      for (const [key, value] of this.filters) {
        if (row[key.split('.').at(-1) ?? key] !== value) {
          return false;
        }
      }
      for (const [key, values] of this.inFilters) {
        if (!values.includes(row[key.split('.').at(-1) ?? key])) {
          return false;
        }
      }
      return true;
    });
  }
}

interface FakeDatabase {
  (table: string): FakeQueryBuilder;
  transaction<T>(callback: (trx: FakeDatabase) => Promise<T>): Promise<T>;
}

function createDatabase(state: DatabaseState): FakeDatabase {
  const db = ((table: string) => new FakeQueryBuilder(table, state)) as FakeDatabase;
  db.transaction = async <T>(callback: (trx: FakeDatabase) => Promise<T>) => callback(db);
  return db;
}

describe('Auth refresh session rotation', () => {
  let state: DatabaseState;

  beforeEach(() => {
    state = {
      refresh_sessions: [],
      users: [
        {
          id: 'user-1',
          status: 'active',
          is_verified: true,
        },
      ],
    };
    getDbMock.mockReturnValue(createDatabase(state));
  });

  it('revokes the consumed token and issues a hashed replacement in its family', async () => {
    const oldToken = 'old-refresh-token';
    state.refresh_sessions.push({
      id: 'session-1',
      user_id: 'user-1',
      token_hash: hashToken(oldToken),
      expires_at: new Date(Date.now() + 60_000),
      is_revoked: false,
      rotated_from: null,
    });

    const result = await refreshSession(oldToken);

    expect(state.refresh_sessions[0]?.is_revoked).toBe(true);
    expect(state.refresh_sessions[1]?.rotated_from).toBe('session-1');
    expect(state.refresh_sessions[1]?.token_hash).toBe(hashToken(result.rawRefreshToken));
    expect(state.refresh_sessions[1]?.token_hash).not.toBe(result.rawRefreshToken);
    expect(
      verifyAccessToken(result.accessToken).exp - verifyAccessToken(result.accessToken).iat,
    ).toBe(900);
  });

  it('rejects a reused token with 401 and revokes only its descendant family', async () => {
    const reusedToken = 'reused-refresh-token';
    state.refresh_sessions.push(
      {
        id: 'family-root',
        user_id: 'user-1',
        token_hash: hashToken(reusedToken),
        expires_at: new Date(Date.now() + 60_000),
        is_revoked: true,
        rotated_from: null,
      },
      {
        id: 'family-child',
        user_id: 'user-1',
        token_hash: hashToken('child-token'),
        expires_at: new Date(Date.now() + 60_000),
        is_revoked: false,
        rotated_from: 'family-root',
      },
      {
        id: 'family-grandchild',
        user_id: 'user-1',
        token_hash: hashToken('grandchild-token'),
        expires_at: new Date(Date.now() + 60_000),
        is_revoked: false,
        rotated_from: 'family-child',
      },
      {
        id: 'other-login',
        user_id: 'user-1',
        token_hash: hashToken('other-login-token'),
        expires_at: new Date(Date.now() + 60_000),
        is_revoked: false,
        rotated_from: null,
      },
    );

    await expect(refreshSession(reusedToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'TOKEN_REUSE_DETECTED',
    });
    expect(state.refresh_sessions[1]?.is_revoked).toBe(true);
    expect(state.refresh_sessions[2]?.is_revoked).toBe(true);
    expect(state.refresh_sessions[3]?.is_revoked).toBe(false);
  });

  it('rejects expired refresh tokens without rotating them', async () => {
    const expiredToken = 'expired-refresh-token';
    state.refresh_sessions.push({
      id: 'expired-session',
      user_id: 'user-1',
      token_hash: hashToken(expiredToken),
      expires_at: new Date(Date.now() - 1),
      is_revoked: false,
      rotated_from: null,
    });

    await expect(refreshSession(expiredToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'REFRESH_EXPIRED',
    });
    expect(state.refresh_sessions).toHaveLength(1);
    expect(state.refresh_sessions[0]?.is_revoked).toBe(false);
  });
});
