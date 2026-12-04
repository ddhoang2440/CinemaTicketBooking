import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const databaseMock = vi.hoisted(() => ({
  getDb: vi.fn(),
}));

vi.mock('../src/config/database.js', () => databaseMock);

import {
  authenticate,
  requireCinemaScope,
  requireRoles,
} from '../src/common/middleware/auth.middleware.js';
import { errorHandler } from '../src/common/middleware/errorHandler.js';
import { signAccessToken } from '../src/common/utils/jwt.util.js';
import type { RoleCode } from '../src/common/types/index.js';

interface RoleAssignment {
  userId: string;
  role: RoleCode;
  cinemaId: string | null;
}

class FakeRoleQuery {
  private userId?: string;
  private role?: string;
  private roles?: readonly string[];
  private cinemaId?: string | null;
  private globalCinemaOnly = false;

  constructor(private readonly assignments: RoleAssignment[]) {}

  join(): this {
    return this;
  }

  where(column: string, value: string): this {
    if (column === 'user_roles.user_id') this.userId = value;
    if (column === 'roles.code') this.role = value;
    if (column === 'user_roles.cinema_id') this.cinemaId = value;
    return this;
  }

  whereIn(column: string, values: readonly string[]): this {
    if (column === 'roles.code') this.roles = values;
    return this;
  }

  whereNull(column: string): this {
    if (column === 'user_roles.cinema_id') this.globalCinemaOnly = true;
    return this;
  }

  async first(): Promise<RoleAssignment | undefined> {
    return this.assignments.find((assignment) => {
      if (assignment.userId !== this.userId) return false;
      if (this.role && assignment.role !== this.role) return false;
      if (this.roles && !this.roles.includes(assignment.role)) return false;
      if (this.globalCinemaOnly && assignment.cinemaId !== null) return false;
      if (this.cinemaId !== undefined && assignment.cinemaId !== this.cinemaId) return false;
      return true;
    });
  }
}

function configureRoleAssignments(assignments: RoleAssignment[]): void {
  databaseMock.getDb.mockReturnValue((table: string) => {
    if (table !== 'user_roles') throw new Error(`Unexpected table: ${table}`);
    return new FakeRoleQuery(assignments);
  });
}

function createAuthorizationApp() {
  const app = express();
  app.get('/customer', authenticate, requireRoles('customer'), (_req, res) => {
    res.sendStatus(204);
  });
  app.get(
    '/cinemas/:cinemaId',
    authenticate,
    requireRoles('admin', 'manager', 'staff'),
    requireCinemaScope((req) => {
      const { cinemaId } = req.params;
      return typeof cinemaId === 'string' ? cinemaId : undefined;
    }),
    (_req, res) => {
      res.sendStatus(204);
    },
  );
  app.use(errorHandler);
  return app;
}

describe('Customer JWT and RBAC middleware', () => {
  beforeEach(() => {
    databaseMock.getDb.mockReset();
  });

  it('rejects missing and invalid access tokens with 401', async () => {
    const app = createAuthorizationApp();

    const missing = await request(app).get('/customer');
    const invalid = await request(app).get('/customer').set('Authorization', 'Bearer invalid');

    expect(missing.status).toBe(401);
    expect(invalid.status).toBe(401);
  });

  it('returns 403 when an authenticated customer lacks the required role', async () => {
    configureRoleAssignments([{ userId: 'user-1', role: 'customer', cinemaId: null }]);
    const token = signAccessToken({ userId: 'user-1', role: 'customer' });

    const response = await request(createAuthorizationApp())
      .get('/cinemas/cinema-a')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
  });

  it('allows a manager only within the assigned cinema, regardless of the token role claim', async () => {
    configureRoleAssignments([{ userId: 'user-1', role: 'manager', cinemaId: 'cinema-a' }]);
    const token = signAccessToken({ userId: 'user-1', role: 'customer' });
    const app = createAuthorizationApp();

    const allowed = await request(app)
      .get('/cinemas/cinema-a')
      .set('Authorization', `Bearer ${token}`);
    const denied = await request(app)
      .get('/cinemas/cinema-b')
      .set('Authorization', `Bearer ${token}`);

    expect(allowed.status).toBe(204);
    expect(denied.status).toBe(403);
  });

  it('allows staff only within the assigned cinema', async () => {
    configureRoleAssignments([{ userId: 'user-2', role: 'staff', cinemaId: 'cinema-a' }]);
    const token = signAccessToken({ userId: 'user-2', role: 'staff' });
    const app = createAuthorizationApp();

    const allowed = await request(app)
      .get('/cinemas/cinema-a')
      .set('Authorization', `Bearer ${token}`);
    const denied = await request(app)
      .get('/cinemas/cinema-b')
      .set('Authorization', `Bearer ${token}`);

    expect(allowed.status).toBe(204);
    expect(denied.status).toBe(403);
  });

  it('allows a globally assigned admin to access any cinema', async () => {
    configureRoleAssignments([{ userId: 'user-1', role: 'admin', cinemaId: null }]);
    const token = signAccessToken({ userId: 'user-1', role: 'admin' });

    const response = await request(createAuthorizationApp())
      .get('/cinemas/cinema-b')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(204);
  });
});
