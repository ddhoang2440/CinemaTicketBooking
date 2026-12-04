import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  SeatsService,
  validateSeatMapIntegrity,
  type ISeatsRepository,
  type SeatRecord,
} from '../src/modules/seats/index.js';

const AUDITORIUM_VALID_ID = '33333333-3333-4333-8333-333333333301';
const AUDITORIUM_CORRUPT_ID = '33333333-3333-4333-8333-333333333399';
const PAIR_1_ID = '44444444-4444-4444-8444-444444444401';
const PAIR_2_ID = '44444444-4444-4444-8444-444444444402';

function makeValidSeats(auditoriumId: string): SeatRecord[] {
  return [
    {
      id: '55555555-5555-4555-8555-555555555501',
      auditorium_id: auditoriumId,
      row_label: 'A',
      seat_number: 1,
      seat_type: 'standard',
      couple_pair_id: null,
      is_active: true,
    },
    {
      id: '55555555-5555-4555-8555-555555555502',
      auditorium_id: auditoriumId,
      row_label: 'A',
      seat_number: 2,
      seat_type: 'standard',
      couple_pair_id: null,
      is_active: false,
    },
    {
      id: '55555555-5555-4555-8555-555555555503',
      auditorium_id: auditoriumId,
      row_label: 'E',
      seat_number: 5,
      seat_type: 'vip',
      couple_pair_id: null,
      is_active: true,
    },
    {
      id: '55555555-5555-4555-8555-555555555504',
      auditorium_id: auditoriumId,
      row_label: 'H',
      seat_number: 1,
      seat_type: 'couple',
      couple_pair_id: PAIR_1_ID,
      is_active: true,
    },
    {
      id: '55555555-5555-4555-8555-555555555505',
      auditorium_id: auditoriumId,
      row_label: 'H',
      seat_number: 2,
      seat_type: 'couple',
      couple_pair_id: PAIR_1_ID,
      is_active: true,
    },
  ];
}

class InMemorySeatsRepo implements ISeatsRepository {
  private readonly seatsByAuditorium: Map<string, SeatRecord[]>;

  constructor(entries: Array<[string, SeatRecord[]]>) {
    this.seatsByAuditorium = new Map(entries);
  }

  async auditoriumExists(auditoriumId: string): Promise<boolean> {
    return this.seatsByAuditorium.has(auditoriumId);
  }

  async findByAuditoriumId(auditoriumId: string): Promise<SeatRecord[]> {
    return this.seatsByAuditorium.get(auditoriumId) ?? [];
  }
}

describe('CA-04 — Unit Tests (Couple Pair & Seat Map Integrity D-15)', () => {
  it('accepts a valid physical seat map with standard, vip, and 2-seat couple pairs', () => {
    expect(() => validateSeatMapIntegrity(makeValidSeats(AUDITORIUM_VALID_ID))).not.toThrow();
  });

  it('rejects a couple seat missing couple_pair_id', () => {
    const seats = makeValidSeats(AUDITORIUM_VALID_ID);
    seats.push({
      id: randomUUID(),
      auditorium_id: AUDITORIUM_VALID_ID,
      row_label: 'H',
      seat_number: 3,
      seat_type: 'couple',
      couple_pair_id: null,
      is_active: true,
    });
    expect(() => validateSeatMapIntegrity(seats)).toThrow(/integrity/i);
  });

  it('rejects a non-couple seat referencing a couple_pair_id', () => {
    const seats = makeValidSeats(AUDITORIUM_VALID_ID);
    seats[0]!.couple_pair_id = PAIR_2_ID;
    expect(() => validateSeatMapIntegrity(seats)).toThrow(/integrity/i);
  });

  it('rejects an orphan couple pair with only 1 seat (D-15)', () => {
    const seats: SeatRecord[] = [
      {
        id: randomUUID(),
        auditorium_id: AUDITORIUM_VALID_ID,
        row_label: 'H',
        seat_number: 1,
        seat_type: 'couple',
        couple_pair_id: PAIR_2_ID,
        is_active: true,
      },
    ];
    expect(() => validateSeatMapIntegrity(seats)).toThrow(/integrity/i);
  });

  it('rejects a couple pair linked to 3 seats (D-15)', () => {
    const seats = makeValidSeats(AUDITORIUM_VALID_ID);
    seats.push({
      id: randomUUID(),
      auditorium_id: AUDITORIUM_VALID_ID,
      row_label: 'H',
      seat_number: 3,
      seat_type: 'couple',
      couple_pair_id: PAIR_1_ID,
      is_active: true,
    });
    expect(() => validateSeatMapIntegrity(seats)).toThrow(/integrity/i);
  });

  it('rejects duplicate seat positions in the same auditorium', () => {
    const seats = makeValidSeats(AUDITORIUM_VALID_ID);
    seats.push({
      id: randomUUID(),
      auditorium_id: AUDITORIUM_VALID_ID,
      row_label: 'A',
      seat_number: 1,
      seat_type: 'standard',
      couple_pair_id: null,
      is_active: true,
    });
    expect(() => validateSeatMapIntegrity(seats)).toThrow(/integrity/i);
  });
});

describe('CA-04 — Seat Map Query API (GET /api/v1/auditoriums/:auditoriumId/seats)', () => {
  const repo = new InMemorySeatsRepo([
    [AUDITORIUM_VALID_ID, makeValidSeats(AUDITORIUM_VALID_ID)],
    [
      AUDITORIUM_CORRUPT_ID,
      [
        {
          id: randomUUID(),
          auditorium_id: AUDITORIUM_CORRUPT_ID,
          row_label: 'H',
          seat_number: 1,
          seat_type: 'couple',
          couple_pair_id: PAIR_2_ID,
          is_active: true,
        },
      ],
    ],
  ]);

  const app = createApp({
    seatsService: new SeatsService(repo),
  });

  it('returns physical seat map with valid couplePairId links for an auditorium', async () => {
    const res = await request(app).get(`/api/v1/auditoriums/${AUDITORIUM_VALID_ID}/seats`);
    expect(res.status).toBe(200);
    expect(res.body.meta.requestId).toBeDefined();
    expect(res.body.data).toHaveLength(5);

    const coupleSeats = res.body.data.filter(
      (s: { seatType: string }) => s.seatType === 'couple',
    );
    expect(coupleSeats).toHaveLength(2);
    expect(coupleSeats[0].couplePairId).toBe(PAIR_1_ID);
    expect(coupleSeats[1].couplePairId).toBe(PAIR_1_ID);

    const standardSeat = res.body.data[0];
    expect(standardSeat).toMatchObject({
      seatId: '55555555-5555-4555-8555-555555555501',
      row: 'A',
      number: 1,
      seatType: 'standard',
      couplePairId: null,
      isActive: true,
    });
  });

  it('supports activeOnly=true query filter', async () => {
    const res = await request(app).get(
      `/api/v1/auditoriums/${AUDITORIUM_VALID_ID}/seats?activeOnly=true`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(4);
    expect(res.body.data.every((s: { isActive: boolean }) => s.isActive)).toBe(true);
  });

  it('returns 404 for non-existent auditorium', async () => {
    const res = await request(app).get(`/api/v1/auditoriums/${randomUUID()}/seats`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('returns 422 for invalid auditoriumId UUID or invalid query param', async () => {
    const badUuid = await request(app).get('/api/v1/auditoriums/invalid-id/seats');
    expect(badUuid.status).toBe(422);
    expect(badUuid.body.error.code).toBe('VALIDATION_ERROR');

    const badQuery = await request(app).get(
      `/api/v1/auditoriums/${AUDITORIUM_VALID_ID}/seats?activeOnly=maybe`,
    );
    expect(badQuery.status).toBe(422);
  });

  it('returns 500 SEAT_MAP_INTEGRITY_ERROR when DB has corrupted orphan couple seat', async () => {
    const res = await request(app).get(`/api/v1/auditoriums/${AUDITORIUM_CORRUPT_ID}/seats`);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('SEAT_MAP_INTEGRITY_ERROR');
  });
});
