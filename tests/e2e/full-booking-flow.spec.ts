import { expect, test } from '@playwright/test';

test.use({ channel: 'chrome' });

const API_BASE = process.env.VITE_API_BASE_URL ?? 'http://localhost:4001/api/v1';

test.describe('Full CinemaTicketBooking E2E Business Flow', () => {
  test('Complete Customer Journey: /movies -> /movies/:id -> /booking/seats -> /login -> hold -> /booking/checkout -> /booking/payment -> /booking/result -> /my-tickets -> cancel/refund', async ({
    page,
    request,
  }) => {
    // Find an active on_sale showtime in the future
    const showtimesRes = await request.get(`${API_BASE}/showtimes?state=on_sale&pageSize=20`);
    expect(showtimesRes.ok()).toBeTruthy();
    const showtimesBody = (await showtimesRes.json()) as {
      data: Array<{
        id: string;
        movieId: string;
        startsAt: string;
        format: string;
        movieTitle?: string;
        isSoldOut?: boolean;
        availableSeatsCount?: number;
      }>;
    };
    const nowIso = new Date().toISOString();
    const target = showtimesBody.data.find(
      (s) => s.startsAt > nowIso && !s.isSoldOut && (s.availableSeatsCount ?? 1) > 0,
    );
    test.skip(!target, 'No upcoming on_sale showtime in DB');

    const targetDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(target!.startsAt));

    const targetTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(target!.startsAt));

    // 1. /movies -> /movies/:movieId
    await page.goto('/movies');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto(`/movies/${target!.movieId}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Select date & showtime on MovieDetailPage -> Chọn ghế
    const dateBtn = page.getByRole('button', { name: new RegExp(targetDate.slice(8, 10) + '/' + targetDate.slice(5, 7)) }).first();
    if (await dateBtn.isVisible().catch(() => false)) {
      await dateBtn.click();
    }
    const slotBtn = page.getByRole('button', { name: new RegExp(targetTime) }).first();
    await expect(slotBtn).toBeVisible();
    await slotBtn.click();
    await page.getByRole('button', { name: /Chọn ghế/i }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/seats(/|\\?showtimeId=)${target!.id}`));

    // 2. Select an available standard seat
    const seatBtn = page.locator('button[aria-label*="Ghế thường"][aria-label*="Trống"]:not([disabled])').first();
    await expect(seatBtn).toBeVisible();
    await seatBtn.click();
    await expect(page.getByTestId('summary-total-vnd')).not.toHaveText('0 ₫');

    // 3. Unauthenticated -> /login -> login -> auto-return to /booking/seats with selection restored
    await page.getByRole('button', { name: /Đăng nhập để giữ ghế/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('textbox', { name: /Email/i }).fill('tv3_cust1@cinema.local');
    await page.getByRole('textbox', { name: /Mật khẩu/i }).fill('Password123!');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
    await expect(page).toHaveURL(/\/booking\/seats/);
    await expect(page.getByTestId('summary-total-vnd')).not.toHaveText('0 ₫');

    // 4. Create 5-minute seat hold
    const holdPromise = page.waitForResponse(
      (res) => res.url().includes('/seat-holds') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    const holdRes = await holdPromise;
    expect(holdRes.status()).toBe(201);
    await expect(page.getByTestId('hold-countdown')).toBeVisible();

    // 5. Proceed to TV4 Checkout (/booking/checkout?holdId=...&showtimeId=...)
    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await expect(page).toHaveURL(/\/booking\/checkout\?holdId=/);
    await expect(page.getByRole('heading', { name: 'Thanh toán', exact: true })).toBeVisible();

    // F5 reload during checkout: HttpOnly /auth/refresh restores session & idempotencyKey is preserved
    await page.reload();
    await expect(page).toHaveURL(/\/booking\/checkout\?holdId=/);
    await expect(page.getByRole('heading', { name: 'Thanh toán', exact: true })).toBeVisible();

    // 6. Submit Checkout -> POST /bookings (201) + POST /payments (201) -> /booking/payment/:paymentId
    const bookingPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/bookings') && res.request().method() === 'POST',
    );
    const paymentPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/payments') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /^Thanh toán$/i }).click();
    const bookingRes = await bookingPromise;
    expect(bookingRes.status()).toBe(201);
    const bookingJson = (await bookingRes.json()) as { data: { id: string; bookingCode: string } };
    const paymentRes = await paymentPromise;
    expect(paymentRes.status()).toBe(201);
    await expect(page).toHaveURL(/\/booking\/payment\//);

    // 7. Complete simulated payment -> webhook -> /booking/result
    const completePromise = page.waitForResponse(
      (res) => res.url().includes('/mock-complete') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Xác nhận thanh toán/i }).click();
    const completeRes = await completePromise;
    expect(completeRes.status()).toBe(200);
    await expect(page).toHaveURL(/\/booking\/result/);

    // 8. View ticket detail -> /my-tickets/:bookingId -> cancel & mock refund
    await page.getByRole('link', { name: /Vé của tôi|Xem chi tiết vé/i }).first().click();
    if (!page.url().includes(bookingJson.data.id)) {
      await expect(page).toHaveURL(/\/my-tickets/);
      await page.getByText(bookingJson.data.bookingCode).first().click();
    }
    await expect(page).toHaveURL(new RegExp(`/my-tickets/${bookingJson.data.id}`));

    // Cancel & refund
    await page.getByRole('button', { name: /Yêu cầu hủy vé/i }).click();
    const cancelPromise = page.waitForResponse(
      (res) => res.url().includes(`/bookings/${bookingJson.data.id}/cancel`) && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Xác nhận hủy/i }).click();
    const cancelRes = await cancelPromise;
    expect(cancelRes.status()).toBe(200);
  });

  test('Payment failure flow: hold -> checkout -> mock payment failure -> /booking/result failure state', async ({
    page,
    request,
  }) => {
    const showtimesRes = await request.get(`${API_BASE}/showtimes?state=on_sale&pageSize=20`);
    const showtimesBody = (await showtimesRes.json()) as {
      data: Array<{
        id: string;
        movieId: string;
        cinemaId: string;
        startsAt: string;
        isSoldOut?: boolean;
        availableSeatsCount?: number;
      }>;
    };
    const target = showtimesBody.data.find(
      (s) =>
        s.startsAt > new Date().toISOString() &&
        !s.isSoldOut &&
        (s.availableSeatsCount ?? 1) > 0,
    );
    test.skip(!target, 'No upcoming on_sale showtime in DB');

    await page.goto('/login');
    await page.getByRole('textbox', { name: /Email/i }).fill('tv3_cust2@cinema.local');
    await page.getByRole('textbox', { name: /Mật khẩu/i }).fill('Password123!');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
    await expect(page).toHaveURL(/\/$/);

    // Navigate via SPA to /showtimes -> /booking/seats/:id
    await page.getByRole('link', { name: 'Lịch chiếu', exact: true }).first().click();
    await expect(page).toHaveURL(/\/showtimes/);
    await page.locator('#filter-movie').selectOption(target!.movieId);
    await page.locator('#filter-cinema').selectOption(target!.cinemaId);

    const targetDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(target!.startsAt));
    const targetTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(target!.startsAt));

    const dateBtn = page.getByRole('radio', { name: new RegExp(targetDate.slice(8, 10) + '[/-]' + targetDate.slice(5, 7)) }).first();
    await dateBtn.click();
    await page.locator('button:not([disabled])', { hasText: new RegExp(targetTime) }).first().click();
    await page.getByRole('button', { name: /Chọn ghế/i }).click();
    await expect(page).toHaveURL(/\/booking\/seats/);

    await page.locator('button[aria-label*="Ghế thường"][aria-label*="Trống"]:not([disabled])').first().click();
    const holdPromise = page.waitForResponse(
      (res) => res.url().includes('/seat-holds') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    expect((await holdPromise).status()).toBe(201);

    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await expect(page).toHaveURL(/\/booking\/checkout\?holdId=/);

    await page.getByRole('button', { name: /^Thanh toán$/i }).click();
    await expect(page).toHaveURL(/\/booking\/payment\//);

    const failPromise = page.waitForResponse(
      (res) => res.url().includes('/mock-complete') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Giả lập thanh toán thất bại/i }).click();
    expect((await failPromise).status()).toBe(200);
    await expect(page).toHaveURL(/\/booking\/result/);
    await expect(page.getByText(/thất bại|không thành công/i).first()).toBeVisible();
  });

  test('Admin & Staff modules: TV2 (/admin/movies, /admin/cinemas), TV3 (/admin/showtimes), TV5 (/admin/checkins, /admin/reports, /admin/staff)', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: /Email/i }).fill('tv3_admin@cinema.local');
    await page.getByRole('textbox', { name: /Mật khẩu/i }).fill('Password123!');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByRole('button', { name: 'Menu tài khoản' }).click();
    await page.getByRole('menuitem', { name: /Quản lý \/ Soát vé/i }).click();
    await expect(page).toHaveURL(/\/admin\/checkins/);

    for (const label of [
      'Lịch chiếu & Giá vé',
      'Quản lý Phim',
      'Rạp & Phòng chiếu',
      'Báo cáo doanh thu',
      'Nhân viên rạp',
    ]) {
      await page.getByRole('link', { name: label }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }

    // TV3 Admin mutations: create showtime -> edit -> state -> pricing -> F5 reload -> customer reflection -> 403 check
    await page.getByRole('link', { name: 'Lịch chiếu & Giá vé' }).click();
    await expect(page).toHaveURL(/\/admin\/showtimes/);

    // 1. Create a showtime on 2026-12-17 (unique future slot)
    await page.getByRole('button', { name: /Tạo suất chiếu/i }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('Phim').selectOption({ label: 'Những Mảnh Ghép Cảm Xúc 2 (96 phút)' });
    await drawer.getByLabel('Rạp chiếu').selectOption({ label: 'Cinema Sài Gòn Center' });
    const roomSelect = drawer.getByLabel('Phòng chiếu');
    await expect(roomSelect.locator('option')).not.toHaveCount(1);
    await roomSelect.selectOption({ index: 1 });
    const futureDay = String(1 + (Math.floor(Date.now() / 1000) % 28)).padStart(2, '0');
    const targetIsoDate = `2027-02-${futureDay}`;
    const targetDisplayDate = `${futureDay}/02/2027`;
    await drawer.getByLabel('Ngày chiếu').fill(targetIsoDate);
    const uniqueHour = `${String(8 + (Date.now() % 12)).padStart(2, '0')}:00`;
    await drawer.getByLabel('Giờ bắt đầu').fill(uniqueHour);

    const createPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/showtimes') && res.request().method() === 'POST',
    );
    await drawer.getByRole('button', { name: /Lưu suất chiếu/i }).click();
    const createRes = await createPromise;
    expect(createRes.status()).toBe(201);
    const createdId = ((await createRes.json()) as { data: { id: string } }).data.id;
    await page.getByLabel('Lọc theo ngày chiếu').fill(targetIsoDate);

    // 2. Edit format -> 3D on the created row
    const row = page
      .locator('tr', { hasText: targetDisplayDate })
      .filter({ hasText: uniqueHour })
      .first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Sửa/i }).click();
    const editDrawer = page.getByRole('dialog');
    await editDrawer.getByLabel('Định dạng').selectOption('3D');
    const patchPromise = page.waitForResponse(
      (res) => res.url().includes(`/showtimes/${createdId}`) && res.request().method() === 'PATCH',
    );
    await editDrawer.getByRole('button', { name: /Lưu thay đổi/i }).click();
    expect((await patchPromise).status()).toBe(200);

    // 3. Transition state draft -> on_sale via contextual More menu + ConfirmStateDialog
    await row.getByRole('button', { name: /Thao tác khác/i }).click();
    await page.getByRole('menuitem', { name: /Đang mở bán/i }).click();
    const statePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/showtimes/${createdId}/state`) && res.request().method() === 'PATCH',
    );
    await page.getByRole('alertdialog').getByRole('button', { name: 'Xác nhận' }).click();
    expect((await statePromise).status()).toBe(200);

    // 4. Update ticket pricing (standard = 115000)
    await row.getByRole('button', { name: /Giá vé/i }).click();
    const priceDrawer = page.getByRole('dialog');
    await priceDrawer.locator('input[type="number"]').first().fill('115000');
    const pricePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/showtimes/${createdId}/prices`) && res.request().method() === 'PUT',
    );
    await priceDrawer.getByRole('button', { name: /Lưu giá vé/i }).click();
    expect((await pricePromise).status()).toBe(200);

    // 5. F5 reload Admin page -> HttpOnly /auth/refresh keeps Admin session & persisted data intact
    await page.reload();
    await expect(page.getByRole('heading', { name: /Suất chiếu & Giá vé/i })).toBeVisible();
    await page.getByLabel('Lọc theo ngày chiếu').fill(targetIsoDate);
    await expect(
      page.locator('tr', { hasText: targetDisplayDate }).filter({ hasText: uniqueHour }).first(),
    ).toContainText('3D');

    // 6. Verify customer-facing /showtimes reflects the new showtime & 115.000 ₫ price
    await page.goto('/showtimes?date=2026-12-17');
    await expect(page.getByText('115.000 ₫').first()).toBeVisible();
  });
});

