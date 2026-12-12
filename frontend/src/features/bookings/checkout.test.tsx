import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch, renderPage } from '@/test/tv4-helpers';
import { CheckoutPage } from './CheckoutPage';
import { RequireAuth } from './RequireAuth';

const hold = {
  id: 'hold-1',
  showtimeId: 'st-1',
  seatIds: ['s1', 's2'],
  status: 'active',
  expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  totalVnd: 190000,
};

const baseRoutes = {
  'GET /seat-holds/hold-1': { data: hold },
  'GET /showtimes/st-1': {
    data: {
      id: 'st-1',
      startsAt: '2026-12-20T10:15:00Z',
      movieTitle: 'Mai',
      cinemaName: 'CINEMAHUB',
    },
  },
  'GET /showtimes/st-1/seats': {
    data: [
      { id: 's1', row: 'D', number: 5 },
      { id: 's2', row: 'D', number: 6 },
    ],
  },
  'GET /concessions': {
    data: [{ id: 'c1', name: 'Bắp rang', unitPriceVnd: 55000, isAvailable: true }],
  },
  'GET /users/me': { data: { user: { id: 'u-1', role: 'customer' } } },
};

afterEach(() => vi.unstubAllGlobals());

const page = { path: '/booking/checkout', url: '/booking/checkout?holdId=hold-1' };

describe('Checkout', () => {
  it('redirects unauthenticated visitors to login with a return path', () => {
    mockFetch({});
    renderPage(
      <RequireAuth>
        <CheckoutPage />
      </RequireAuth>,
      { ...page, user: null },
    );
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/login?returnTo=%2Fbooking%2Fcheckout%3FholdId%3Dhold-1',
    );
  });

  it('prefills name/email from the signed-in user, keeps email read-only and shows server totals', async () => {
    mockFetch(baseRoutes);
    renderPage(<CheckoutPage />, page);

    expect(await screen.findByDisplayValue('Nguyễn Văn A')).toBeInTheDocument();
    expect(screen.getByLabelText('Email *')).toHaveValue('a@cinema.vn');
    expect(screen.getByLabelText('Email *')).toHaveAttribute('readonly');
    expect(await screen.findByText(/D5, D6/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tăng Bắp rang' }));
    expect(screen.getAllByText(/245\.000/).length).toBeGreaterThan(0);
  });

  it('reports a missing hold id', () => {
    mockFetch({});
    renderPage(<CheckoutPage />, { path: '/booking/checkout', url: '/booking/checkout' });
    expect(screen.getByText('Thiếu thông tin giữ ghế')).toBeInTheDocument();
  });

  it('creates the booking then the payment, reusing one idempotency key on retry', async () => {
    let paymentAttempts = 0;
    const { calls } = mockFetch({
      ...baseRoutes,
      'POST /bookings': { status: 201, data: { id: 'b-1', totalVnd: 245000 } },
      'POST /payments': () => {
        paymentAttempts += 1;
        return paymentAttempts === 1
          ? {
              status: 502,
              error: { code: 'PAYMENT_UNAVAILABLE', message: 'Dịch vụ thanh toán lỗi' },
            }
          : { status: 201, data: { paymentId: 'p-1', bookingId: 'b-1', status: 'initiated' } };
      },
    });
    renderPage(<CheckoutPage />, page);
    await screen.findByDisplayValue('Nguyễn Văn A');
    fireEvent.click(screen.getByRole('button', { name: 'Tăng Bắp rang' }));

    fireEvent.click(screen.getByRole('button', { name: 'Thanh toán' }));
    expect(await screen.findByText(/PAYMENT_UNAVAILABLE/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thanh toán' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/booking/payment/p-1?bookingId=b-1',
      ),
    );

    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.url.split('/').slice(-1)[0])).toEqual([
      'bookings',
      'payments',
      'bookings',
      'payments',
    ]);
    expect(new Set(posts.map((c) => c.headers.get('Idempotency-Key'))).size).toBe(1);
    expect(posts[0]?.body).toMatchObject({
      holdGroupId: 'hold-1',
      contact: { fullName: 'Nguyễn Văn A', email: 'a@cinema.vn' },
      concessions: [{ concessionId: 'c1', quantity: 1 }],
    });
    expect(posts[1]?.body).toEqual({ bookingId: 'b-1', method: 'mock' });
  });

  it('shows a link back to showtimes when the hold expired', async () => {
    mockFetch({
      ...baseRoutes,
      'POST /bookings': {
        status: 410,
        error: { code: 'HOLD_EXPIRED', message: 'Seat hold has expired' },
      },
    });
    renderPage(<CheckoutPage />, page);
    await screen.findByDisplayValue('Nguyễn Văn A');
    fireEvent.click(screen.getByRole('button', { name: 'Thanh toán' }));
    expect(await screen.findByRole('link', { name: 'Chọn lại suất chiếu' })).toHaveAttribute(
      'href',
      '/showtimes',
    );
  });

  it('disables payment when the hold is no longer active', async () => {
    mockFetch({
      ...baseRoutes,
      'GET /seat-holds/hold-1': {
        data: { ...hold, expiresAt: new Date(Date.now() - 1000).toISOString() },
      },
    });
    renderPage(<CheckoutPage />, page);
    expect(await screen.findByText('Thời gian giữ ghế đã hết.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thanh toán' })).toBeDisabled();
  });
});
