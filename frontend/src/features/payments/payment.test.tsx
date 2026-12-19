import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch, renderPage } from '@/test/tv4-helpers';
import { PaymentPage } from './PaymentPage';

const booking = {
  data: { id: 'b-1', bookingCode: 'ABC123', status: 'pending_payment', totalVnd: 245000 },
};
const page = { path: '/booking/payment/:paymentId', url: '/booking/payment/p-1?bookingId=b-1' };

afterEach(() => vi.unstubAllGlobals());

describe('Mock payment page', () => {
  it('shows the amount and the no-real-charge note', async () => {
    mockFetch({ 'GET /bookings/b-1': booking });
    renderPage(<PaymentPage />, page);
    expect(await screen.findByText(/245\.000/)).toBeInTheDocument();
    expect(screen.getByText('Thanh toán mô phỏng — không trừ tiền thật')).toBeInTheDocument();
  });

  it.each([
    ['Xác nhận thanh toán', 'succeeded'],
    ['Giả lập thanh toán thất bại', 'failed'],
  ])('%s completes the payment and opens the result page', async (label, outcome) => {
    const { calls } = mockFetch({
      'GET /bookings/b-1': booking,
      'POST /payments/p-1/mock-complete': { data: { paymentId: 'p-1', paymentStatus: outcome } },
    });
    renderPage(<PaymentPage />, page);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/booking/result?bookingId=b-1'),
    );
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ outcome });
  });

  it('reports a failed request and stays on the page', async () => {
    mockFetch({
      'GET /bookings/b-1': booking,
      'POST /payments/p-1/mock-complete': {
        status: 409,
        error: { code: 'PAYMENT_ALREADY_SUCCEEDED', message: 'Đã thanh toán' },
      },
    });
    renderPage(<PaymentPage />, page);
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));
    expect(await screen.findByText(/PAYMENT_ALREADY_SUCCEEDED/)).toBeInTheDocument();
    expect(screen.queryByTestId('location')).not.toBeInTheDocument();
  });
});
