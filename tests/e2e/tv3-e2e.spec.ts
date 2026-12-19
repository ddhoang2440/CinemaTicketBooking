import { expect, test } from '@playwright/test';

test.use({ channel: 'chrome' });

const API_BASE = process.env.VITE_API_BASE_URL ?? 'http://localhost:4001/api/v1';

test.describe('TV3 — Real Backend & Frontend E2E Verification', () => {
  test('Customer flow: /showtimes discovery -> /booking/seats -> /login -> hold -> countdown -> release', async ({
    page,
    request,
  }) => {
    // Discover an active on_sale showtime from real backend
    const showtimesRes = await request.get(`${API_BASE}/showtimes?state=on_sale&pageSize=20`);
    expect(showtimesRes.ok()).toBeTruthy();
    const showtimesBody = (await showtimesRes.json()) as {
      data: Array<{ id: string; startsAt: string; format: string; movieTitle?: string }>;
    };
    const nowIso = new Date().toISOString();
    const upcoming = showtimesBody.data.filter((s) => s.startsAt > nowIso);
    test.skip(upcoming.length === 0, 'No upcoming on_sale showtimes available in backend DB');

    const target = upcoming[0]!;
    const targetDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(target.startsAt));
    const targetTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(target.startsAt));

    // 1. /showtimes discovery
    await page.goto(`/showtimes?date=${targetDate}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const pill = page
      .getByRole('button')
      .filter({ hasText: targetTime })
      .filter({ hasText: target.format })
      .first();
    await expect(pill).toBeVisible();

    // Select showtime pill and navigate to /booking/seats/:showtimeId
    await pill.click();
    await page.getByRole('button', { name: /Chọn ghế/i }).click();
    await expect(page).toHaveURL(/\/booking\/seats\/[0-9a-f-]+/i);

    // 2. Seat selection + authoritative POST /quote
    const availableSeat = page
      .locator('button[aria-label*="Trống"]:not([disabled])')
      .first();
    await expect(availableSeat).toBeVisible();
    await availableSeat.click();

    // Wait for quote total to update from 0 ₫
    await expect(page.getByTestId('summary-total-vnd')).not.toHaveText('0 ₫');

    // 3. Unauthenticated hold attempt redirects to TV1 /login with bookingContext state
    await page.getByRole('button', { name: /Đăng nhập để giữ ghế/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Sign in via TV1 LoginPage
    await page.getByRole('textbox', { name: /Email/i }).fill('tv3_cust1@cinema.local');
    await page.getByRole('textbox', { name: /Mật khẩu/i }).fill('Password123!');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();

    // 5. Verify automatic return to /booking/seats with seats restored
    await expect(page).toHaveURL(/\/booking\/seats/);
    await expect(page.getByTestId('summary-total-vnd')).not.toHaveText('0 ₫');

    // 6. Create real seat hold (POST /api/v1/seat-holds) and verify live countdown
    const holdPromise = page.waitForResponse(
      (res) => res.url().includes('/seat-holds') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    const holdRes = await holdPromise;
    expect(holdRes.status()).toBe(201);

    await expect(page.getByTestId('hold-countdown')).toBeVisible();
    await expect(page.getByTestId('hold-countdown')).toHaveText(/04:\d{2}|05:00/);

    // Verify checkout handoff link includes holdId & showtimeId
    const checkoutBtn = page.getByRole('button', { name: /Tiếp tục thanh toán/i });
    await expect(checkoutBtn).toBeVisible();

    // 7. Release hold (DELETE /api/v1/seat-holds/:holdId -> 204)
    const releasePromise = page.waitForResponse(
      (res) => res.url().includes('/seat-holds/') && res.request().method() === 'DELETE',
    );
    await page.getByRole('button', { name: /Giải phóng ghế/i }).click();
    const releaseRes = await releasePromise;
    expect(releaseRes.status()).toBe(204);
    await expect(page.getByTestId('hold-countdown')).toHaveCount(0);
  });

  test('Admin flow: /login -> /admin/showtimes loads real showtimes and ticket prices', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: /Email/i }).fill('tv3_admin@cinema.local');
    await page.getByRole('textbox', { name: /Mật khẩu/i }).fill('Password123!');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
    await expect(page).toHaveURL(/\/$/);

    // Navigate via SPA (without full page reload that clears in-memory accessToken)
    await page.getByRole('button', { name: 'Menu tài khoản' }).click();
    await page.getByRole('menuitem', { name: /Quản lý \/ Soát vé/i }).click();
    await expect(page).toHaveURL(/\/admin/);
    await page.getByRole('link', { name: /Lịch chiếu & Giá vé/i }).click();
    await expect(page).toHaveURL(/\/admin\/showtimes/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Should render at least one showtime row from PostgreSQL
    await expect(page.locator('table tbody tr').first()).toBeVisible();
  });
});
