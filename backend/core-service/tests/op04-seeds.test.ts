import { describe, expect, it } from 'vitest';
import { formatVietnamDateTime } from '@cinema/shared-utils';
import { DEMO_USER_IDS, DEMO_USER_PASSWORD } from '../db/seeds-demo/02_demo_users.js';
import { DEMO_SHOWTIME_IDS, DEMO_SHOWTIMES } from '../db/seeds-demo/03_showtimes_demo.js';

describe('OP-04 (SCRUM-49) — Demo Seeds & Timezone Verification', () => {
  it('seeds the required 20/12/2026 19:30 Asia/Ho_Chi_Minh showtime in UTC', () => {
    const target = DEMO_SHOWTIMES.find((s) => s.id === DEMO_SHOWTIME_IDS.mai_q1_1930);
    expect(target).toBeDefined();
    expect(target!.starts_at).toBe('2026-12-20T12:30:00.000Z');
    expect(target!.state).toBe('on_sale');

    const formattedVn = formatVietnamDateTime(target!.starts_at);
    expect(formattedVn).toContain('20/12/2026');
    expect(formattedVn).toContain('19:30');
  });

  it('respects >= 15-minute turnaround buffer between showtimes in the same auditorium', () => {
    const room1 = DEMO_SHOWTIMES.filter(
      (s) => s.auditorium_id === '30000000-0000-4000-8000-000000000001',
    ).sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());

    expect(room1.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < room1.length; i += 1) {
      const prevEnd = new Date(room1[i - 1]!.ends_at).getTime();
      const nextStart = new Date(room1[i]!.starts_at).getTime();
      expect(nextStart - prevEnd).toBeGreaterThanOrEqual(15 * 60 * 1000);
    }
  });

  it('defines all 4 demo user role IDs and strong demo password', () => {
    expect(Object.keys(DEMO_USER_IDS)).toEqual(['admin', 'manager_q1', 'staff_q1', 'customer']);
    expect(DEMO_USER_PASSWORD.length).toBeGreaterThanOrEqual(8);
  });
});
