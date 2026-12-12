import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch, renderPage } from '@/test/tv4-helpers';
import { BookingResultPage } from './BookingResultPage';

const detail = {
  id: 'b-1',
  bookingCode: 'ABC123',
  status: 'confirmed',
  totalVnd: 190000,
  showtime: {
    id: 'st',
    startsAt: '2026-12-20T10:15:00Z',
    endsAt: '2026-12-20T12:15:00Z',
    format: '2D',
  },
  movie: { id: 'm', title: 'Mai', posterUrl: null },
  cinema: { id: 'c', name: 'CINEMAHUB' },
  auditorium: { id: 'a', name: 'Phòng 01' },
  seats: [
    { seatId: 's1', label: 'D5', seatType: 'standard', unitPriceVnd: 95000 },
    { seatId: 's2', label: 'D6', seatType: 'standard', unitPriceVnd: 95000 },
  ],
  concessions: [],
  tickets: [
    { id: 't1', seatId: 's1', seatLabel: 'D5', status: 'valid', qrCode: 'qr1' },
    { id: 't2', seatId: 's2', seatLabel: 'D6', status: 'valid', qrCode: 'qr2' },
  ],
  payment: null,
  cancellable: true,
};

const page = { path: '/booking/result', url: '/booking/result?bookingId=b-1' };

afterEach(() => vi.unstubAllGlobals());

describe('Booking result', () => {
  it('shows success with CTAs and no QR', async () => {
    mockFetch({ 'GET /bookings/b-1': { data: detail } });
    const { container } = renderPage(<BookingResultPage />, page);
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công!' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem vé của tôi' })).toHaveAttribute(
      'href',
      '/my-tickets/b-1',
    );
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toBeInTheDocument();
    expect(container.querySelector('svg[role="img"]')).toBeNull();
  });

  it('shows the payment failure state without success claims', async () => {
    mockFetch({
      'GET /bookings/b-1': { data: { ...detail, status: 'payment_failed', tickets: [] } },
    });
    renderPage(<BookingResultPage />, page);
    expect(await screen.findByText('Thanh toán thất bại')).toBeInTheDocument();
    expect(screen.queryByText('Đặt vé thành công!')).not.toBeInTheDocument();
  });

  it('shows the expired state with a link back to seat selection', async () => {
    mockFetch({ 'GET /bookings/b-1': { data: { ...detail, status: 'expired', tickets: [] } } });
    renderPage(<BookingResultPage />, page);
    expect(await screen.findByText('Ghế không còn được giữ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toHaveAttribute(
      'href',
      '/showtimes',
    );
    expect(screen.queryByText(/đã được hoàn tiền/)).not.toBeInTheDocument();
  });

  it('tells the customer a late payment was refunded', async () => {
    const payment = {
      paymentId: 'p',
      method: 'mock',
      status: 'refunded',
      amountVnd: 1,
      processedAt: null,
    };
    mockFetch({
      'GET /bookings/b-1': { data: { ...detail, status: 'expired', tickets: [], payment } },
    });
    renderPage(<BookingResultPage />, page);
    expect(await screen.findByText(/đã được hoàn tiền mô phỏng/)).toBeInTheDocument();
  });

  it('shows a neutral notice when confirmed but tickets are not issued yet', async () => {
    mockFetch({ 'GET /bookings/b-1': { data: { ...detail, tickets: [] } } });
    renderPage(<BookingResultPage />, page);
    expect(await screen.findByText('Thanh toán đã được xác nhận')).toBeInTheDocument();
    expect(screen.queryByText('Đặt vé thành công!')).not.toBeInTheDocument();
  });

  it('polls while pending, then succeeds when the booking is confirmed', async () => {
    let calls = 0;
    mockFetch({
      'GET /bookings/b-1': () => {
        calls += 1;
        return { data: calls < 3 ? { ...detail, status: 'pending_payment', tickets: [] } : detail };
      },
    });
    renderPage(<BookingResultPage pollIntervalMs={20} pollTimeoutMs={5000} />, page);
    expect(await screen.findByText('Đang xác nhận thanh toán...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công!' })).toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(3);
  });

  it('gives up polling and shows the unknown outcome with a retry button', async () => {
    mockFetch({
      'GET /bookings/b-1': { data: { ...detail, status: 'pending_payment', tickets: [] } },
    });
    renderPage(<BookingResultPage pollIntervalMs={20} pollTimeoutMs={120} />, page);
    expect(await screen.findByText('Chúng tôi đang xác minh thanh toán')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('reports a load error with retry', async () => {
    mockFetch({
      'GET /bookings/b-1': {
        status: 404,
        error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found' },
      },
    });
    renderPage(<BookingResultPage />, page);
    expect(await screen.findByText('Không thể tải kết quả đặt vé')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
