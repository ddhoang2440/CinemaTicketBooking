import { randomBytes, scrypt } from 'node:crypto';
import type { Knex } from 'knex';

const ROLE_IDS = {
  customer: '00000000-0000-4000-8000-000000000001',
  staff: '00000000-0000-4000-8000-000000000002',
  manager: '00000000-0000-4000-8000-000000000003',
  admin: '00000000-0000-4000-8000-000000000004',
} as const;

const HCM_Q1_CINEMA_ID = '20000000-0000-4000-8000-000000000001';

async function hashDemoPassword(password: string): Promise<string> {
  const cost = 16_384;
  const blockSize = 8;
  const parallelization = 1;
  const salt = randomBytes(16);
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: cost, r: blockSize, p: parallelization, maxmem: 64 * 1024 * 1024 }, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
  return ['scrypt', cost, blockSize, parallelization, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * OP-04 (SCRUM-49) — Idempotent Demo Users & Role Assignments Seed
 * Owner: TV5 (Võ Minh Huy)
 *
 * Creates 4 verified demo accounts matching README.md:
 *   - admin@cinema.vn       (admin, global)
 *   - manager.q1@cinema.vn  (manager, CINEMAHUB Quận 1)
 *   - staff.q1@cinema.vn    (staff, CINEMAHUB Quận 1)
 *   - customer@cinema.vn    (customer)
 * Demo password for all 4 accounts: CinemaDemo@2026
 */
export const DEMO_USER_IDS = {
  admin: '70000000-0000-4000-8000-000000000001',
  manager_q1: '70000000-0000-4000-8000-000000000002',
  staff_q1: '70000000-0000-4000-8000-000000000003',
  customer: '70000000-0000-4000-8000-000000000004',
} as const;

export const DEMO_USER_PASSWORD = 'CinemaDemo@2026';

export async function seed(knex: Knex): Promise<void> {
  const passwordHash = await hashDemoPassword(DEMO_USER_PASSWORD);
  const verifiedAt = new Date('2026-12-01T00:00:00.000Z');

  const users = [
    {
      id: DEMO_USER_IDS.admin,
      email: 'admin@cinema.vn',
      password_hash: passwordHash,
      full_name: 'Quản Trị Viên Hệ Thống',
      phone: '0901000001',
      status: 'active',
      is_verified: true,
      verified_at: verifiedAt,
      role_id: ROLE_IDS.admin,
    },
    {
      id: DEMO_USER_IDS.manager_q1,
      email: 'manager.q1@cinema.vn',
      password_hash: passwordHash,
      full_name: 'Nguyễn Quản Lý Quận 1',
      phone: '0901000002',
      status: 'active',
      is_verified: true,
      verified_at: verifiedAt,
      role_id: ROLE_IDS.manager,
    },
    {
      id: DEMO_USER_IDS.staff_q1,
      email: 'staff.q1@cinema.vn',
      password_hash: passwordHash,
      full_name: 'Trần Nhân Viên Soát Vé',
      phone: '0901000003',
      status: 'active',
      is_verified: true,
      verified_at: verifiedAt,
      role_id: ROLE_IDS.staff,
    },
    {
      id: DEMO_USER_IDS.customer,
      email: 'customer@cinema.vn',
      password_hash: passwordHash,
      full_name: 'Lê Khách Hàng Mẫu',
      phone: '0901000004',
      status: 'active',
      is_verified: true,
      verified_at: verifiedAt,
      role_id: ROLE_IDS.customer,
    },
  ];

  await knex
    .withSchema('core')
    .into('users')
    .insert(users)
    .onConflict('id')
    .merge({
      email: knex.raw('excluded.email'),
      password_hash: knex.raw('excluded.password_hash'),
      full_name: knex.raw('excluded.full_name'),
      phone: knex.raw('excluded.phone'),
      status: knex.raw('excluded.status'),
      is_verified: knex.raw('excluded.is_verified'),
      verified_at: knex.raw('excluded.verified_at'),
      role_id: knex.raw('excluded.role_id'),
      updated_at: knex.fn.now(),
    });

  const userRoles = [
    {
      id: '71000000-0000-4000-8000-000000000001',
      user_id: DEMO_USER_IDS.admin,
      role_id: ROLE_IDS.admin,
      cinema_id: null,
    },
    {
      id: '71000000-0000-4000-8000-000000000002',
      user_id: DEMO_USER_IDS.manager_q1,
      role_id: ROLE_IDS.manager,
      cinema_id: HCM_Q1_CINEMA_ID,
    },
    {
      id: '71000000-0000-4000-8000-000000000003',
      user_id: DEMO_USER_IDS.staff_q1,
      role_id: ROLE_IDS.staff,
      cinema_id: HCM_Q1_CINEMA_ID,
    },
    {
      id: '71000000-0000-4000-8000-000000000004',
      user_id: DEMO_USER_IDS.customer,
      role_id: ROLE_IDS.customer,
      cinema_id: null,
    },
  ];

  await knex
    .withSchema('core')
    .into('user_roles')
    .insert(userRoles)
    .onConflict('id')
    .merge({
      user_id: knex.raw('excluded.user_id'),
      role_id: knex.raw('excluded.role_id'),
      cinema_id: knex.raw('excluded.cinema_id'),
      updated_at: knex.fn.now(),
    });
}
