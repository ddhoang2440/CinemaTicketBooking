import type { Knex } from 'knex';

const MOVIE_IDS = {
  mai: '10000000-0000-4000-8000-000000000001',
  lat_mat_7: '10000000-0000-4000-8000-000000000002',
  dune_2: '10000000-0000-4000-8000-000000000003',
  inside_out_2: '10000000-0000-4000-8000-000000000004',
  deadpool_3: '10000000-0000-4000-8000-000000000005',
} as const;

const CINEMA_IDS = {
  hcm_q1: '20000000-0000-4000-8000-000000000001',
  hcm_q7: '20000000-0000-4000-8000-000000000002',
  hn_ba_dinh: '20000000-0000-4000-8000-000000000003',
} as const;

const AUDITORIUM_IDS = {
  hcm_q1_room1: '30000000-0000-4000-8000-000000000001',
  hcm_q1_room2: '30000000-0000-4000-8000-000000000002',
  hcm_q7_room1: '30000000-0000-4000-8000-000000000003',
  hn_bd_room1: '30000000-0000-4000-8000-000000000004',
} as const;

/**
 * OP-04 (SCRUM-49) — Idempotent Vietnamese Showtimes & Ticket Prices Seed
 * Owner: TV5 (Võ Minh Huy)
 *
 * Includes required demo showtime: 20/12/2026 19:30 Asia/Ho_Chi_Minh (= 2026-12-20T12:30:00.000Z UTC).
 * All prices are integer VND (D-18). All showtimes respect the 15-minute auditorium buffer (D-11).
 */
export const DEMO_SHOWTIME_IDS = {
  mai_q1_1930: '60000000-0000-4000-8000-000000000001',
  lat_mat_7_q1_room2_2000: '60000000-0000-4000-8000-000000000002',
  dune_2_q7_1900: '60000000-0000-4000-8000-000000000003',
  inside_out_2_hn_1830: '60000000-0000-4000-8000-000000000004',
  deadpool_3_q1_2215: '60000000-0000-4000-8000-000000000005',
} as const;

export const DEMO_SHOWTIMES = [
  {
    // 20/12/2026 19:30 Asia/Ho_Chi_Minh -> 2026-12-20T12:30:00.000Z (Mai: 131m -> ends 21:41 VN / 14:41Z)
    id: DEMO_SHOWTIME_IDS.mai_q1_1930,
    movie_id: MOVIE_IDS.mai,
    cinema_id: CINEMA_IDS.hcm_q1,
    auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
    starts_at: '2026-12-20T12:30:00.000Z',
    ends_at: '2026-12-20T14:41:00.000Z',
    format: '2D',
    subtitle_type: 'original',
    state: 'on_sale',
  },
  {
    // 20/12/2026 22:15 Asia/Ho_Chi_Minh -> 2026-12-20T15:15:00.000Z (34m buffer after Mai ends in room 1)
    id: DEMO_SHOWTIME_IDS.deadpool_3_q1_2215,
    movie_id: MOVIE_IDS.deadpool_3,
    cinema_id: CINEMA_IDS.hcm_q1,
    auditorium_id: AUDITORIUM_IDS.hcm_q1_room1,
    starts_at: '2026-12-20T15:15:00.000Z',
    ends_at: '2026-12-20T17:23:00.000Z',
    format: '2D',
    subtitle_type: 'subtitled',
    state: 'on_sale',
  },
  {
    // 20/12/2026 20:00 Asia/Ho_Chi_Minh -> 2026-12-20T13:00:00.000Z (Room 2)
    id: DEMO_SHOWTIME_IDS.lat_mat_7_q1_room2_2000,
    movie_id: MOVIE_IDS.lat_mat_7,
    cinema_id: CINEMA_IDS.hcm_q1,
    auditorium_id: AUDITORIUM_IDS.hcm_q1_room2,
    starts_at: '2026-12-20T13:00:00.000Z',
    ends_at: '2026-12-20T15:18:00.000Z',
    format: '2D',
    subtitle_type: 'original',
    state: 'on_sale',
  },
  {
    // 20/12/2026 19:00 Asia/Ho_Chi_Minh -> 2026-12-20T12:00:00.000Z (Q7 IMAX)
    id: DEMO_SHOWTIME_IDS.dune_2_q7_1900,
    movie_id: MOVIE_IDS.dune_2,
    cinema_id: CINEMA_IDS.hcm_q7,
    auditorium_id: AUDITORIUM_IDS.hcm_q7_room1,
    starts_at: '2026-12-20T12:00:00.000Z',
    ends_at: '2026-12-20T14:46:00.000Z',
    format: 'IMAX',
    subtitle_type: 'subtitled',
    state: 'on_sale',
  },
  {
    // 21/12/2026 18:30 Asia/Ho_Chi_Minh -> 2026-12-21T11:30:00.000Z (Ba Dinh)
    id: DEMO_SHOWTIME_IDS.inside_out_2_hn_1830,
    movie_id: MOVIE_IDS.inside_out_2,
    cinema_id: CINEMA_IDS.hn_ba_dinh,
    auditorium_id: AUDITORIUM_IDS.hn_bd_room1,
    starts_at: '2026-12-21T11:30:00.000Z',
    ends_at: '2026-12-21T13:06:00.000Z',
    format: '3D',
    subtitle_type: 'dubbed',
    state: 'on_sale',
  },
] as const;

export async function seed(knex: Knex): Promise<void> {
  await knex
    .withSchema('core')
    .into('showtimes')
    .insert([...DEMO_SHOWTIMES])
    .onConflict('id')
    .merge({
      movie_id: knex.raw('excluded.movie_id'),
      cinema_id: knex.raw('excluded.cinema_id'),
      auditorium_id: knex.raw('excluded.auditorium_id'),
      starts_at: knex.raw('excluded.starts_at'),
      ends_at: knex.raw('excluded.ends_at'),
      format: knex.raw('excluded.format'),
      subtitle_type: knex.raw('excluded.subtitle_type'),
      state: knex.raw('excluded.state'),
      updated_at: knex.fn.now(),
    });

  const prices: Array<{ showtime_id: string; seat_type: string; amount_vnd: number }> = [];
  for (const st of DEMO_SHOWTIMES) {
    const multiplier = st.format === 'IMAX' ? 1.4 : st.format === '3D' ? 1.2 : 1;
    prices.push(
      {
        showtime_id: st.id,
        seat_type: 'standard',
        amount_vnd: Math.round(95_000 * multiplier),
      },
      {
        showtime_id: st.id,
        seat_type: 'vip',
        amount_vnd: Math.round(125_000 * multiplier),
      },
      {
        showtime_id: st.id,
        seat_type: 'couple',
        amount_vnd: Math.round(220_000 * multiplier),
      },
    );
  }

  await knex
    .withSchema('core')
    .into('ticket_prices')
    .insert(prices)
    .onConflict(['showtime_id', 'seat_type'])
    .merge({
      amount_vnd: knex.raw('excluded.amount_vnd'),
      updated_at: knex.fn.now(),
    });
}
