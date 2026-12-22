import { expect, test } from '@playwright/test';

const VIEWPORTS = [360, 768, 1280] as const;

test.describe('TV2 Week 4 — Catalog Responsive & Accessibility QA', () => {
  test('renders /movies cleanly without horizontal overflow at 360px, 768px, and 1280px', async ({
    page,
  }) => {
    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/movies');

      await expect(page.getByRole('heading', { name: 'Danh sách phim' })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Phim đang chiếu' })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Phim sắp chiếu' })).toBeVisible();

      // Accessible labeled controls for SCRUM-43 & SCRUM-53
      await expect(page.getByLabel('Tìm tên phim')).toBeVisible();
      await expect(page.getByLabel('Cụm rạp')).toBeVisible();
      await expect(page.getByLabel('Ngày chiếu')).toBeVisible();
      await expect(page.getByLabel('Định dạng')).toBeVisible();
      await expect(page.getByLabel('Khung giờ chiếu')).toBeVisible();
      await expect(page.getByLabel('Thể loại')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow detected on /movies at ${width}px`).toBe(false);
    }

    // SCRUM-35: Any rendered movie poster image must declare loading="lazy"
    const posterImages = page.locator('article img');
    const count = await posterImages.count();
    for (let i = 0; i < count; i += 1) {
      await expect(posterImages.nth(i)).toHaveAttribute('loading', 'lazy');
    }
  });

  test('renders /cinemas cleanly without horizontal overflow at 360px, 768px, and 1280px', async ({
    page,
  }) => {
    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/cinemas');

      await expect(page.getByRole('heading', { name: 'Hệ thống rạp chiếu' })).toBeVisible();
      await expect(page.getByLabel('Tìm theo tên hoặc địa chỉ rạp')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow detected on /cinemas at ${width}px`).toBe(false);
    }
  });
});
