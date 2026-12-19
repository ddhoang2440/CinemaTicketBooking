import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/common/middleware/authorize.js';
import { ReportsService } from '../src/modules/reports/reports.service.js';
import type { ReportsRepository } from '../src/modules/reports/reports.repository.js';

const CINEMA_A = '11111111-1111-4111-8111-111111111111';
const CINEMA_B = '22222222-2222-4222-8222-222222222222';
const MANAGER_ID = '55555555-5555-4555-8555-555555555555';

describe('OP-01 — ReportsService Unit & Scope Tests', () => {
  it('computes revenue report and occupancy summary accurately', async () => {
    const mockRepo = {
      cinemaExists: vi.fn(async () => true),
      getRevenueAndTicketsByMovie: vi.fn(async () => ({
        totalRevenueVnd: 450000,
        totalTickets: 5,
        byMovie: [
          {
            movieId: 'mov-1',
            movieTitle: 'Mai',
            ticketsSold: 5,
            revenueVnd: 450000,
          },
        ],
      })),
      getOccupancyByShowtime: vi.fn(async () => ({
        totalTickets: 5,
        totalCapacity: 50,
        totalRevenueVnd: 450000,
        byShowtime: [
          {
            showtimeId: 'sh-1',
            movieTitle: 'Mai',
            auditoriumName: 'Phòng 1',
            startsAt: '2026-12-20T12:30:00.000Z',
            ticketsSold: 5,
            capacity: 50,
            occupancyRate: 0.1,
            revenueVnd: 450000,
          },
        ],
      })),
    } as unknown as ReportsRepository;

    const service = new ReportsService(mockRepo, () => ({}) as Knex);
    const manager = { userId: MANAGER_ID, roles: ['manager'], cinemaId: CINEMA_A };
    const query = { cinemaId: CINEMA_A, from: '2026-12-01', to: '2026-12-31' };

    const revenue = await service.getRevenueReport(query, manager);
    expect(revenue.revenueVnd).toBe(450000);
    expect(revenue.currency).toBe('VND');
    expect(revenue.byMovie).toHaveLength(1);

    const summary = await service.getSummaryReport(query, manager);
    expect(summary.totalTickets).toBe(5);
    expect(summary.totalVnd).toBe(450000);
    expect(summary.occupancyRate).toBe(0.1);
    expect(summary.totalCapacity).toBe(50);
  });

  it('rejects manager querying another cinema with 403 FORBIDDEN', async () => {
    const mockRepo = {
      cinemaExists: vi.fn(async () => true),
    } as unknown as ReportsRepository;

    const service = new ReportsService(mockRepo, () => ({}) as Knex);
    const manager = { userId: MANAGER_ID, roles: ['manager'], cinemaId: CINEMA_A };

    await expect(
      service.getRevenueReport(
        { cinemaId: CINEMA_B, from: '2026-12-01', to: '2026-12-31' },
        manager,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});

describe('OP-01 — Reports API RBAC & Validation Tests', () => {
  const app = createApp();
  const prevDbUrl = process.env.DATABASE_URL;

  beforeAll(() => {
    delete process.env.DATABASE_URL;
  });

  afterAll(() => {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
  });

  it('returns 403 FORBIDDEN when staff (non-manager) requests revenue report', async () => {
    const staffToken = signAccessToken({
      sub: MANAGER_ID,
      roles: ['staff'],
      cinemaId: CINEMA_A,
    });

    const res = await request(app)
      .get('/api/v1/reports/revenue')
      .query({ cinemaId: CINEMA_A, from: '2026-12-01', to: '2026-12-31' })
      .set('Authorization', `Bearer ${staffToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 400 VALIDATION_ERROR when from > to', async () => {
    const managerToken = signAccessToken({
      sub: MANAGER_ID,
      roles: ['manager'],
      cinemaId: CINEMA_A,
    });

    const res = await request(app)
      .get('/api/v1/reports/occupancy')
      .query({ cinemaId: CINEMA_A, from: '2026-12-31', to: '2026-12-01' })
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
