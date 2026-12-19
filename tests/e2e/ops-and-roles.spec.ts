import { expect, test } from '@playwright/test';

test.describe('OP-04 (SCRUM-24) — Staff/Manager Role Guards & Booking Routes E2E', () => {
  test('blocks unauthenticated access to /admin/checkins, /admin/reports, /admin/staff', async ({
    page,
  }) => {
    for (const route of ['/admin/checkins', '/admin/reports', '/admin/staff']) {
      await page.goto(route);
      await expect(
        page.getByRole('heading', { name: 'Khu vực dành cho Nhân viên / Quản trị viên' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Đăng nhập' }).first()).toBeVisible();
    }
  });

  test('navigates between public catalog, booking, and auth routes', async ({ page }) => {
    await page.goto('/movies');
    await expect(page.getByText('Danh sách Phim')).toBeVisible();

    await page.goto('/booking/seats');
    await expect(page.getByText('Chọn ghế ngồi')).toBeVisible();

    await page.goto('/login');
    await expect(page.getByText('Đăng nhập thành viên')).toBeVisible();
  });

  test('verifies all 3 backend /health endpoints when E2E_FULL_STACK=true', async ({ request }) => {
    test.skip(
      process.env.E2E_FULL_STACK !== 'true',
      'Set E2E_FULL_STACK=true when running against Docker Compose stack',
    );

    const endpoints = [
      process.env.CORE_HEALTH_URL ?? 'http://localhost:4001/health',
      process.env.PAYMENT_HEALTH_URL ?? 'http://localhost:4002/health',
      process.env.NOTIFICATION_HEALTH_URL ?? 'http://localhost:4003/health',
    ];

    for (const url of endpoints) {
      const res = await request.get(url);
      expect(res.status(), `${url} should return 200`).toBe(200);
      const body = (await res.json()) as { data?: { status?: string } };
      expect(body.data?.status).toBe('ok');
    }
  });
});
