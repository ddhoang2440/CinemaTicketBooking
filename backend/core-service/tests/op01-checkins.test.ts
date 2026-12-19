import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/common/middleware/authorize.js';
import { CheckinsService } from '../src/modules/checkins/checkins.service.js';
import type { CheckinsRepository } from '../src/modules/checkins/checkins.repository.js';
import type {
  ShowtimeSummaryRow,
  TicketCheckinLookupRow,
} from '../src/modules/checkins/checkins.types.js';

const CINEMA_A = '11111111-1111-4111-8111-111111111111';
const CINEMA_B = '22222222-2222-4222-8222-222222222222';
const SHOWTIME_ID = '33333333-3333-4333-8333-333333333333';
const TICKET_ID = '44444444-4444-4444-8444-444444444444';
const STAFF_ID = '55555555-5555-4555-8555-555555555555';

function makeShowtime(startsAt: Date, cinemaId = CINEMA_A): ShowtimeSummaryRow {
  return {
    id: SHOWTIME_ID,
    cinema_id: cinemaId,
    cinema_name: 'CINEMAHUB Quận 1',
    auditorium_name: 'Phòng 1',
    movie_title: 'Đào, Phở và Piano',
    starts_at: startsAt,
    state: 'on_sale',
  };
}

function makeTicketRow(
  startsAt: Date,
  overrides: Partial<TicketCheckinLookupRow> = {},
): TicketCheckinLookupRow {
  return {
    ticket_id: TICKET_ID,
    booking_id: '66666666-6666-4666-8666-666666666666',
    booking_code: 'BK-20261205-001',
    booking_status: 'confirmed',
    customer_name: 'Nguyễn Văn A',
    customer_email: 'a@example.com',
    showtime_id: SHOWTIME_ID,
    showtime_starts_at: startsAt,
    showtime_state: 'on_sale',
    cinema_id: CINEMA_A,
    cinema_name: 'CINEMAHUB Quận 1',
    auditorium_name: 'Phòng 1',
    movie_title: 'Đào, Phở và Piano',
    seat_id: '77777777-7777-4777-8777-777777777777',
    row_label: 'D',
    seat_number: 5,
    seat_type: 'standard',
    ticket_status: 'valid',
    checkin_id: null,
    checked_in_at: null,
    ...overrides,
  };
}

function createFakeDb(): Knex {
  return {
    transaction: async (cb: (trx: Knex) => Promise<unknown>) => cb({} as Knex),
  } as unknown as Knex;
}

describe('OP-01 — CheckinsService Unit & Boundary Tests (CT-11, CT-12)', () => {
  it('CT-11: rejects check-in at T-31m and T+31m, accepts at T-30m and T+30m', async () => {
    const showtimeStart = new Date('2026-12-20T12:30:00.000Z');
    const mockRepo = {
      findShowtimeById: vi.fn(async () => makeShowtime(showtimeStart)),
      findTicketByQrHash: vi.fn(async () => makeTicketRow(showtimeStart)),
      insertCheckin: vi.fn(async () => ({
        id: 'chk-1',
        checked_in_at: new Date('2026-12-20T12:00:00.000Z'),
      })),
      markTicketUsed: vi.fn(async () => undefined),
      insertAuditLog: vi.fn(async () => undefined),
      listAttendeesByShowtime: vi.fn(async () => []),
    } as unknown as CheckinsRepository;

    const service = new CheckinsService(mockRepo, createFakeDb);
    const staff = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_A };
    const input = { qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID };

    // T - 31 minutes -> rejected
    await expect(
      service.checkinTicket(input, staff, new Date(showtimeStart.getTime() - 31 * 60 * 1000)),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CHECKIN_OUTSIDE_WINDOW' });

    // T + 31 minutes -> rejected
    await expect(
      service.checkinTicket(input, staff, new Date(showtimeStart.getTime() + 31 * 60 * 1000)),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CHECKIN_OUTSIDE_WINDOW' });

    // T - 30 minutes -> accepted
    const atEarlyEdge = await service.checkinTicket(
      input,
      staff,
      new Date(showtimeStart.getTime() - 30 * 60 * 1000),
    );
    expect(atEarlyEdge.ticketId).toBe(TICKET_ID);
    expect(atEarlyEdge.seatLabel).toBe('D5');

    // T + 30 minutes -> accepted
    const atLateEdge = await service.checkinTicket(
      input,
      staff,
      new Date(showtimeStart.getTime() + 30 * 60 * 1000),
    );
    expect(atLateEdge.ticketId).toBe(TICKET_ID);
  });

  it('CT-12: rejects duplicate check-in when ticket is already used or checked in', async () => {
    const showtimeStart = new Date('2026-12-20T12:30:00.000Z');
    const mockRepo = {
      findShowtimeById: vi.fn(async () => makeShowtime(showtimeStart)),
      findTicketByQrHash: vi.fn(async () =>
        makeTicketRow(showtimeStart, {
          ticket_status: 'used',
          checkin_id: 'existing-chk-1',
          checked_in_at: new Date('2026-12-20T12:15:00.000Z'),
        }),
      ),
    } as unknown as CheckinsRepository;

    const service = new CheckinsService(mockRepo, createFakeDb);
    const staff = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_A };

    await expect(
      service.checkinTicket(
        { qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID },
        staff,
        showtimeStart,
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'ALREADY_CHECKED_IN' });
  });

  it('enforces cinema scope: rejects staff from another cinema with 403 FORBIDDEN', async () => {
    const showtimeStart = new Date('2026-12-20T12:30:00.000Z');
    const mockRepo = {
      findShowtimeById: vi.fn(async () => makeShowtime(showtimeStart, CINEMA_A)),
    } as unknown as CheckinsRepository;

    const service = new CheckinsService(mockRepo, createFakeDb);
    const otherStaff = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_B };

    await expect(
      service.verifyCheckin(
        { qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID },
        otherStaff,
        showtimeStart,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('verifyCheckin returns valid=false for cancelled ticket and mismatched showtime', async () => {
    const showtimeStart = new Date('2026-12-20T12:30:00.000Z');
    const mockRepo = {
      findShowtimeById: vi.fn(async () => makeShowtime(showtimeStart, CINEMA_A)),
      findTicketByQrHash: vi
        .fn()
        .mockResolvedValueOnce(makeTicketRow(showtimeStart, { ticket_status: 'cancelled' }))
        .mockResolvedValueOnce(
          makeTicketRow(showtimeStart, { showtime_id: '99999999-9999-4999-8999-999999999999' }),
        ),
    } as unknown as CheckinsRepository;

    const service = new CheckinsService(mockRepo, createFakeDb);
    const staff = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_A };

    const cancelled = await service.verifyCheckin(
      { qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID },
      staff,
      showtimeStart,
    );
    expect(cancelled.valid).toBe(false);
    expect(cancelled.reason).toContain('cancelled');

    const mismatched = await service.verifyCheckin(
      { qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID },
      staff,
      showtimeStart,
    );
    expect(mismatched.valid).toBe(false);
    expect(mismatched.reason).toContain('showtime');
  });

  it('SCRUM-50: listShowtimeAttendees returns attendees for assigned cinema and rejects other cinema (403)', async () => {
    const showtimeStart = new Date('2026-12-20T12:30:00.000Z');
    const mockRepo = {
      findShowtimeById: vi.fn(async () => makeShowtime(showtimeStart, CINEMA_A)),
      listAttendeesByShowtime: vi.fn(async () => [
        {
          ticketId: TICKET_ID,
          bookingCode: 'BK-20261205-001',
          customerName: 'Nguyễn Văn A',
          customerEmail: 'a@example.com',
          seatLabel: 'D5',
          seatType: 'standard',
          ticketStatus: 'valid',
          checkedInAt: null,
        },
      ]),
    } as unknown as CheckinsRepository;

    const service = new CheckinsService(mockRepo, createFakeDb);

    // Staff in assigned cinema A -> succeeds
    const staffA = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_A };
    const result = await service.listShowtimeAttendees(SHOWTIME_ID, staffA);
    expect(result.showtime.cinema_id).toBe(CINEMA_A);
    expect(result.attendees).toHaveLength(1);
    expect(result.attendees[0]?.seatLabel).toBe('D5');

    // Staff in another cinema B -> 403 FORBIDDEN
    const staffB = { userId: STAFF_ID, roles: ['staff'], cinemaId: CINEMA_B };
    await expect(service.listShowtimeAttendees(SHOWTIME_ID, staffB)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  });
});

describe('OP-01 — Checkins & Reports API RBAC & Validation Tests', () => {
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

  it('returns 401 UNAUTHORIZED when calling /api/v1/checkins without bearer token', async () => {
    const res = await request(app)
      .post('/api/v1/checkins')
      .send({ qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID });

    expect(res.status).toBe(401);
  });

  it('returns 403 FORBIDDEN when customer calls staff check-in endpoint', async () => {
    const customerToken = signAccessToken({
      sub: STAFF_ID,
      roles: ['customer'],
    });

    const res = await request(app)
      .post('/api/v1/checkins')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrCode: 'valid-qr-token-123456', showtimeId: SHOWTIME_ID });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 400 VALIDATION_ERROR when staff sends malformed check-in body', async () => {
    const staffToken = signAccessToken({
      sub: STAFF_ID,
      roles: ['staff'],
      cinemaId: CINEMA_A,
    });

    const res = await request(app)
      .post('/api/v1/checkins')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrCode: 'short', showtimeId: 'not-a-uuid' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('SCRUM-50: rejects customer and unauthenticated calls to GET /api/v1/checkins/showtimes/:showtimeId/attendees', async () => {
    const unauth = await request(app).get(`/api/v1/checkins/showtimes/${SHOWTIME_ID}/attendees`);
    expect(unauth.status).toBe(401);

    const customerToken = signAccessToken({
      sub: STAFF_ID,
      roles: ['customer'],
    });
    const forbidden = await request(app)
      .get(`/api/v1/checkins/showtimes/${SHOWTIME_ID}/attendees`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });
});
