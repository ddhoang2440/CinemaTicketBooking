import { expect, test } from '@playwright/test';

test.describe('Cinema Ticket Booking System — Home & Responsive E2E', () => {
  test('loads home page with CINEMAHUB header, navigation and footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Phim đang chiếu' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Phim sắp chiếu' })).toBeVisible();
    await expect(page.getByLabel('Đặt vé nhanh')).toBeVisible();
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Phim' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Rạp chiếu' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Lịch chiếu' })).toBeVisible();
    await expect(page.getByText('© 2026 CINEMAHUB')).toBeVisible();
  });

  test('renders cleanly without horizontal overflow at 360px, 768px, and 1280px', async ({ page }) => {
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow, `Horizontal overflow detected at ${width}px`).toBe(false);
    }
  });
});
