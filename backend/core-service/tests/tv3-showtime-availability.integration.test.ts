import { createHmac, randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knexFactory from 'knex';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUDITORIUM_IDS, CINEMA_IDS, MOVIE_IDS } from '../db/seeds/01_catalog.js';
import { createApp } from '../src/app.js';
import { closeDb } from '../src/config/database.js';
import { env } from '../src/config/env.js';

function signTestJwt(sub: string): string {
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(
    JSON.stringify({ sub, iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE, iat: now, exp: now + 900 }),
  ).toString('base64url');
  const s = createHmac('sha256', env.JWT_SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}

const adminUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.SH01_TEST_DATABASE_URL ??
  process.env.BO01_TEST_DATABASE_URL;

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'db',
  'migrations',
);
const seedsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'db',
  'seeds',
);

describe.skipIf(!adminUrl)('TV3 Showtime Metadata & Seat Availability (PG17)', () => {
  const dbName = `tv3_avail_${randomBytes(4).toString('hex')}`;
  let admin: pg.Client;
  let dbUrl: string;
  let kn: ReturnType<typeof knexFactory>;
  const previousDbUrl = process.env.DATABASE_URL;
  const app = createApp();
  let adminToken = '';

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName}"`);
    const u = new URL(adminUrl!);
    u.pathname = `/${dbName}`;
    dbUrl = u.toString();

    const c = new pg.Client({ connectionString: dbUrl });
    await c.connect();
    await c.query('CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE SCHEMA IF NOT EXISTS core;');
    await c.end();

    kn = knexFactory({
      client: 'pg',
      connection: dbUrl,
      searchPath: ['core'],
      migrations: { directory: migrationsDir, schemaName: 'core', tableName: 'knex_migrations', extension: 'ts' },
    });
    await kn.migrate.latest();
    await kn.seed.run({ directory: seedsDir });

    const [adm] = await kn('core.users')
      .insert({
        email: 'tv3.admin@cinema.test',
        password_hash: '$2b$10$dummyhashfortestingonly12345678901234567890123456',
        full_name: 'TV3 Admin',
        status: 'active',
        is_verified: true,
        verified_at: new Date(),
      })
      .returning('id');
    const role = await kn('core.roles').where({ code: 'admin' }).first();
    await kn('core.user_roles').insert({ user_id: adm.id, role_id: role.id, cinema_id: null });
    adminToken = signTestJwt(adm.id);

    await closeDb();
    process.env.DATABASE_URL = dbUrl;
  }, 30_000);

  afterAll(async () => {
    await closeDb();
    process.env.DATABASE_URL = previousDbUrl;
    if (kn) await kn.destroy();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      await admin.end();
    }
  });

  it('preserves NULL subtitle_type on existing showtimes, computes live availability, and blocks incomplete couple pairs / missing prices / non-on_sale states', async () => {
    // 1. Pre-existing / omitted subtitle_type row stays NULL
    const s1 = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const e1 = new Date(s1.getTime() + 135 * 60 * 1000);
    const [legacyShowtime] = await kn('core.showtimes')
      .insert({
        movie_id: MOVIE_IDS.mai,
        cinema_id: CINEMA_IDS.hcm_q1,
        auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
        starts_at: s1.toISOString(),
        ends_at: e1.toISOString(),
        format: '2D',
        state: 'on_sale',
      })
      .returning('*');
    expect(legacyShowtime.subtitle_type).toBeNull();

    // Price only standard and couple (omit vip -> missing price)
    await kn('core.ticket_prices').insert([
      { showtime_id: legacyShowtime.id, seat_type: 'standard', amount_vnd: 90000 },
      { showtime_id: legacyShowtime.id, seat_type: 'couple', amount_vnd: 200000 },
    ]);

    // Deactivate 1 half of couple pair in hcm_q1_room1
    const coupleSeats = await kn('core.seats')
      .where({ auditorium_id: AUDITORIUM_IDS.hcm_q1_room1, seat_type: 'couple' })
      .orderBy('seat_number')
      .limit(2);
    expect(coupleSeats).toHaveLength(2);
    await kn('core.seats').where({ id: coupleSeats[0].id }).update({ is_active: false });

    const listRes = await request(app)
      .get('/api/v1/showtimes')
      .query({ movieId: MOVIE_IDS.mai });
    expect(listRes.status).toBe(200);
    const dto = listRes.body.data.find((x: { id: string }) => x.id === legacyShowtime.id);
    expect(dto).toMatchObject({
      subtitleType: null,
      movieTitle: 'Mai',
      minPriceVnd: 90000,
      isSoldOut: false,
    });
    expect(dto.availableSeatsCount).toBeGreaterThan(0);

    // Seat availability checks
    const seatsRes = await request(app).get(`/api/v1/showtimes/${legacyShowtime.id}/seats`);
    expect(seatsRes.status).toBe(200);
    const seats: Array<{ id: string; type: string; status: string }> = seatsRes.body.data;
    // Missing price (vip) -> unavailable
    expect(seats.filter((s) => s.type === 'vip').every((s) => s.status === 'unavailable')).toBe(true);
    // Partner of inactive couple seat -> also unavailable!
    expect(seats.find((s) => s.id === coupleSeats[0].id)?.status).toBe('unavailable');
    expect(seats.find((s) => s.id === coupleSeats[1].id)?.status).toBe('unavailable');

    // Transition showtime to sales_paused -> availableSeatsCount becomes 0 and all open seats become unavailable
    const pauseRes = await request(app)
      .patch(`/api/v1/showtimes/${legacyShowtime.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'sales_paused' });
    expect(pauseRes.status).toBe(200);
    const pausedDetail = await request(app).get(`/api/v1/showtimes/${legacyShowtime.id}`);
    expect(pausedDetail.status).toBe(200);
    expect(pausedDetail.body.data.availableSeatsCount).toBe(0);
    expect(pausedDetail.body.data.isSoldOut).toBe(false);

    const pausedSeatsRes = await request(app).get(`/api/v1/showtimes/${legacyShowtime.id}/seats`);
    expect(pausedSeatsRes.status).toBe(200);
    expect(
      pausedSeatsRes.body.data.every((s: { status: string }) => s.status === 'unavailable'),
    ).toBe(true);

    // 2. Create new showtime with explicit subtitleType = 'dubbed'
    const s2 = new Date(Date.now() + 30 * 60 * 60 * 1000);
    const createRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        movieId: MOVIE_IDS.mai,
        cinemaId: CINEMA_IDS.hcm_q1,
        auditoriumId: AUDITORIUM_IDS.hcm_q1_room1,
        startsAt: s2.toISOString(),
        format: '2D',
        subtitleType: 'dubbed',
        state: 'on_sale',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.subtitleType).toBe('dubbed');
  });
});

