import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch, renderPage } from '@/test/tv4-helpers';
import { MyTicketsPage } from './MyTicketsPage';
import { TicketDetailPage } from './TicketDetailPage';

const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
const past = new Date(Date.now() - 3 * 86_400_000).toISOString();

function summary(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    bookingCode: `CODE${id}`,
    status: 'confirmed',
    totalVnd: 190000,
    createdAt: past,
    expiresAt: past,
    showtime: { id: 'st', startsAt: future, endsAt: future, format: '2D' },
    movie: { id: 'm', title: `Phim ${id}`, posterUrl: null },
    cinema: { id: 'c', name: 'CINEMAHUB' },
    auditorium: { id: 'a', name: 'Phòng 01' },
    seats: [{ seatId: 's1', label: 'D5' }],
    ticketCount: 1,
    ticketStatuses: ['valid'],
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('My tickets', () => {
  const list = [
    summary('up'),
    summary('old', { showtime: { id: 'st', startsAt: past, endsAt: past, format: '2D' } }),
    summary('gone', { status: 'cancelled' }),
    summary('pend', { status: 'pending_payment', ticketCount: 0, ticketStatuses: [] }),
  ];
  const page = { path: '/my-tickets', url: '/my-tickets' };

  it('groups bookings into tabs with counts and filters by search', async () => {
    mockFetch({ 'GET /bookings/me': { data: list } });
    renderPage(<MyTicketsPage />, page);

    expect(await screen.findByRole('tab', { name: 'Sắp diễn ra (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Lịch sử (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đã hủy (1)' })).toBeInTheDocument();
    expect(screen.getByText('Phim up')).toBeInTheDocument();
    expect(screen.getByText('Chờ thanh toán')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Xem chi tiết vé' })[0]).toHaveAttribute(
      'href',
      '/my-tickets/up',
    );

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sắp diễn ra (2)' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Lịch sử (1)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Phim old')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Tìm theo tên phim hoặc mã đặt vé'), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('Không tìm thấy vé phù hợp.')).toBeInTheDocument();
  });

  it('shows the empty state and the loading skeleton', async () => {
    mockFetch({ 'GET /bookings/me': { data: [] } });
    renderPage(<MyTicketsPage />, page);
    expect(screen.getByLabelText('Đang tải vé của bạn')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('Chưa có vé nào trong mục này.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Khám phá phim' })).toBeInTheDocument();
  });

  it('shows an error with retry, and a login prompt on 401', async () => {
    mockFetch({
      'GET /bookings/me': { status: 500, error: { code: 'INTERNAL', message: 'Lỗi máy chủ' } },
    });
    const first = renderPage(<MyTicketsPage />, page);
    expect(await screen.findByText('Không thể tải danh sách vé')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    first.unmount();

    mockFetch({
      'GET /bookings/me': { status: 401, error: { code: 'UNAUTHORIZED', message: 'x' } },
    });
    renderPage(<MyTicketsPage />, page);
    expect(await screen.findByRole('link', { name: 'Đăng nhập lại' })).toBeInTheDocument();
  });
});

describe('Ticket detail', () => {
  const detail = (overrides: Record<string, unknown> = {}) => ({
    ...summary('b-1', { ticketStatuses: ['valid', 'used'], ticketCount: 2 }),
    contact: { fullName: 'A', email: 'a@x.vn', phone: null },
    seats: [
      { seatId: 's1', label: 'D5', seatType: 'standard', unitPriceVnd: 95000 },
      { seatId: 's2', label: 'D6', seatType: 'standard', unitPriceVnd: 95000 },
    ],
    concessions: [],
    tickets: [
      { id: 't1', seatId: 's1', seatLabel: 'D5', status: 'valid', qrCode: 'QR-TOKEN-1' },
      { id: 't2', seatId: 's2', seatLabel: 'D6', status: 'used', qrCode: null },
    ],
    payment: {
      paymentId: 'p',
      method: 'mock',
      status: 'succeeded',
      amountVnd: 190000,
      processedAt: null,
    },
    cancellable: true,
    ...overrides,
  });
  const page = { path: '/my-tickets/:bookingId', url: '/my-tickets/b-1' };

  it('renders a QR only for a valid ticket and a notice for a used one', async () => {
    mockFetch({ 'GET /bookings/b-1': { data: detail() } });
    const { container } = renderPage(<TicketDetailPage />, page);

    expect(await screen.findByRole('button', { name: 'Vé 1 — Ghế D5' })).toBeInTheDocument();
    expect(container.querySelector('svg[role="img"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Vé 2 — Ghế D6' }));
    expect(container.querySelector('svg[role="img"]')).toBeNull();
    expect(screen.getByText('Vé đã được check-in, mã QR không còn hiệu lực.')).toBeInTheDocument();
    expect(screen.getByText('Đã thanh toán')).toBeInTheDocument();
  });

  it('disables cancellation with the reason when the booking is not cancellable', async () => {
    mockFetch({ 'GET /bookings/b-1': { data: detail({ cancellable: false }) } });
    renderPage(<TicketDetailPage />, page);
    const button = await screen.findByRole('button', { name: 'Yêu cầu hủy vé' });
    expect(button).toBeDisabled();
    expect(screen.getByText('Đã có vé được check-in nên không thể hủy.')).toBeInTheDocument();
  });

  it('cancels after confirmation and refetches the booking', async () => {
    let cancelled = false;
    const { calls } = mockFetch({
      'GET /bookings/b-1': () => ({
        data: cancelled
          ? detail({ status: 'cancelled', cancellable: false, tickets: [] })
          : detail({
              tickets: [{ id: 't1', seatId: 's1', seatLabel: 'D5', status: 'valid', qrCode: 'Q' }],
            }),
      }),
      'POST /bookings/b-1/cancel': () => {
        cancelled = true;
        return { data: { id: 'b-1', status: 'cancelled' } };
      },
    });
    renderPage(<TicketDetailPage />, page);
    fireEvent.click(await screen.findByRole('button', { name: 'Yêu cầu hủy vé' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/190\.000/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy' }));

    expect(await screen.findByText('Đã gửi yêu cầu hủy vé')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Yêu cầu hủy vé' })).toBeDisabled(),
    );
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('offers a refund retry when an earlier cancellation is still pending', async () => {
    mockFetch({
      'GET /bookings/b-1': { data: detail({ status: 'cancellation_pending', tickets: [] }) },
    });
    renderPage(<TicketDetailPage />, page);
    expect(await screen.findByRole('button', { name: 'Thử hoàn tiền lại' })).toBeEnabled();
  });

  it('shows the API error without claiming success when cancellation fails', async () => {
    mockFetch({
      'GET /bookings/b-1': { data: detail() },
      'POST /bookings/b-1/cancel': {
        status: 409,
        error: { code: 'CANCELLATION_CUTOFF', message: 'Quá hạn hủy' },
      },
    });
    renderPage(<TicketDetailPage />, page);
    fireEvent.click(await screen.findByRole('button', { name: 'Yêu cầu hủy vé' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận hủy' }),
    );
    expect(await screen.findByText(/CANCELLATION_CUTOFF/)).toBeInTheDocument();
    expect(screen.queryByText('Đã gửi yêu cầu hủy vé')).not.toBeInTheDocument();
  });

  it('shows loading, not-found and error states', async () => {
    mockFetch({
      'GET /bookings/b-1': { status: 404, error: { code: 'BOOKING_NOT_FOUND', message: 'x' } },
    });
    renderPage(<TicketDetailPage />, page);
    expect(screen.getByLabelText('Đang tải chi tiết vé')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('Không tìm thấy vé')).toBeInTheDocument();
  });
});
