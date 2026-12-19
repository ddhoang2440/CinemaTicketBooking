import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UserRole } from '@cinema/shared-types';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/common/middleware/authorize.js';
import { closeDb } from '../src/config/database.js';
import { ROLE_IDS } from '../db/seeds/00_roles.js';
import { CINEMA_IDS } from '../db/seeds/01_catalog.js';
import {
  initCinemaSchemasAndExtensions,
  startDisposablePg17,
  type DisposablePg17Container,
} from './helpers/pg17-container.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../db/migrations');
const seedsDir = path.resolve(__dirname, '../db/seeds');

function signUserJwt(userId: string, role: UserRole, cinemaId: string | null = null): string {
  return signAccessToken({ sub: userId, roles: [role], cinemaId });
}

describe('OP-03 Staff Management API (PG17 Integration)', () => {
  let container: DisposablePg17Container | null = null;
  let db: Knex;
  let app: ReturnType<typeof createApp>;

  const adminId = randomUUID();
  const managerQ1Id = randomUUID();
  const managerQ7Id = randomUUID();
  const staffQ1Id = randomUUID();
  const staffQ7Id = randomUUID();
  const customerId = randomUUID();

  beforeAll(async () => {
    container = await startDisposablePg17();
    const connectionString = container.adminUrl;
    process.env.DATABASE_URL = connectionString;
    process.env.DB_SCHEMA = 'core';
    await initCinemaSchemasAndExtensions(connectionString);

    db = knex({
      client: 'pg',
      connection: connectionString,
      searchPath: ['core', 'public'],
    });

    await db.migrate.latest({ directory: migrationsDir, schemaName: 'core' });
    await db.seed.run({ directory: seedsDir });

    await db('core.users').insert([
      {
        id: adminId,
        email: 'stafftest_admin@cinema.local',
        password_hash: 'hash',
        full_name: 'Admin StaffTest',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.admin,
        cinema_id: null,
      },
      {
        id: managerQ1Id,
        email: 'stafftest_mgr_q1@cinema.local',
        password_hash: 'hash',
        full_name: 'Manager Q1',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: managerQ7Id,
        email: 'stafftest_mgr_q7@cinema.local',
        password_hash: 'hash',
        full_name: 'Manager Q7',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.manager,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
      {
        id: staffQ1Id,
        email: 'stafftest_st_q1@cinema.local',
        password_hash: 'hash',
        full_name: 'Staff Q1',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q1,
      },
      {
        id: staffQ7Id,
        email: 'stafftest_st_q7@cinema.local',
        password_hash: 'hash',
        full_name: 'Staff Q7',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.staff,
        cinema_id: CINEMA_IDS.hcm_q7,
      },
      {
        id: customerId,
        email: 'stafftest_cust@cinema.local',
        password_hash: 'hash',
        full_name: 'Customer StaffTest',
        status: 'active',
        is_verified: true,
        role_id: ROLE_IDS.customer,
        cinema_id: null,
      },
    ]);

    await db('core.user_roles').insert([
      { user_id: adminId, role_id: ROLE_IDS.admin, cinema_id: null },
      { user_id: managerQ1Id, role_id: ROLE_IDS.manager, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: managerQ7Id, role_id: ROLE_IDS.manager, cinema_id: CINEMA_IDS.hcm_q7 },
      { user_id: staffQ1Id, role_id: ROLE_IDS.staff, cinema_id: CINEMA_IDS.hcm_q1 },
      { user_id: staffQ7Id, role_id: ROLE_IDS.staff, cinema_id: CINEMA_IDS.hcm_q7 },
      { user_id: customerId, role_id: ROLE_IDS.customer, cinema_id: null },
    ]);

    app = createApp();
  }, 60_000);

  afterAll(async () => {
    await db?.destroy();
    await closeDb();
    if (container) {
      await container.stop();
    }
  });

  it('rejects unauthenticated, customer, and staff access to /api/v1/users/staff', async () => {
    const unauth = await request(app).get('/api/v1/users/staff');
    expect(unauth.status).toBe(401);

    const cust = await request(app)
      .get('/api/v1/users/staff')
      .set('Authorization', `Bearer ${signUserJwt(customerId, 'customer')}`);
    expect(cust.status).toBe(403);

    const stf = await request(app)
      .get('/api/v1/users/staff')
      .set('Authorization', `Bearer ${signUserJwt(staffQ1Id, 'staff', CINEMA_IDS.hcm_q1)}`);
    expect(stf.status).toBe(403);
  });

  it('returns only assigned-cinema staff/managers for Manager and blocks cross-cinema query', async () => {
    const res = await request(app)
      .get('/api/v1/users/staff')
      .set('Authorization', `Bearer ${signUserJwt(managerQ1Id, 'manager', CINEMA_IDS.hcm_q1)}`);

    expect(res.status).toBe(200);
    const emails = (res.body.data as Array<{ email: string }>).map((x) => x.email);
    expect(emails).toContain('stafftest_st_q1@cinema.local');
    expect(emails).toContain('stafftest_mgr_q1@cinema.local');
    expect(emails).not.toContain('stafftest_st_q7@cinema.local');
    expect(emails).not.toContain('stafftest_cust@cinema.local');

    const cross = await request(app)
      .get(`/api/v1/users/staff?cinemaId=${CINEMA_IDS.hcm_q7}`)
      .set('Authorization', `Bearer ${signUserJwt(managerQ1Id, 'manager', CINEMA_IDS.hcm_q1)}`);
    expect(cross.status).toBe(403);
  });

  it('allows Admin to view all staff and filter by cinemaId', async () => {
    const allRes = await request(app)
      .get('/api/v1/users/staff')
      .set('Authorization', `Bearer ${signUserJwt(adminId, 'admin')}`);
    expect(allRes.status).toBe(200);
    const allEmails = (allRes.body.data as Array<{ email: string }>).map((x) => x.email);
    expect(allEmails).toContain('stafftest_st_q1@cinema.local');
    expect(allEmails).toContain('stafftest_st_q7@cinema.local');

    const q7Res = await request(app)
      .get(`/api/v1/users/staff?cinemaId=${CINEMA_IDS.hcm_q7}`)
      .set('Authorization', `Bearer ${signUserJwt(adminId, 'admin')}`);
    expect(q7Res.status).toBe(200);
    const q7Emails = (q7Res.body.data as Array<{ email: string }>).map((x) => x.email);
    expect(q7Emails).toContain('stafftest_st_q7@cinema.local');
    expect(q7Emails).not.toContain('stafftest_st_q1@cinema.local');
  });

  it('updates staff status within scope and blocks cross-cinema or other-manager edits', async () => {
    const okRes = await request(app)
      .patch(`/api/v1/users/staff/${staffQ1Id}/status`)
      .set('Authorization', `Bearer ${signUserJwt(managerQ1Id, 'manager', CINEMA_IDS.hcm_q1)}`)
      .send({ status: 'disabled' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toEqual({ id: staffQ1Id, status: 'disabled' });

    const crossEdit = await request(app)
      .patch(`/api/v1/users/staff/${staffQ7Id}/status`)
      .set('Authorization', `Bearer ${signUserJwt(managerQ1Id, 'manager', CINEMA_IDS.hcm_q1)}`)
      .send({ status: 'disabled' });
    expect(crossEdit.status).toBe(403);

    const mgrEdit = await request(app)
      .patch(`/api/v1/users/staff/${managerQ7Id}/status`)
      .set('Authorization', `Bearer ${signUserJwt(adminId, 'admin')}`)
      .send({ status: 'active' });
    expect(mgrEdit.status).toBe(200);
  });
});
