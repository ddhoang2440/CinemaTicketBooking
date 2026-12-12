import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { seatsApi } from '@/features/seats/api/seatsApi';
import { SeatSelectionPage } from '@/features/seats/pages/SeatSelectionPage';
import type { SeatStateDto } from '@/features/seats/types';
import { toggleSeatSelection } from '@/features/seats/utils/seatSelection';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import { AdminShowtimesPage } from '@/features/showtimes/pages/AdminShowtimesPage';
import { ShowtimesDiscoveryPage } from '@/features/showtimes/pages/ShowtimesDiscoveryPage';
import type { ShowtimeDto } from '@/features/showtimes/types';
import { ApiClientError } from '@/lib/api/client';
import { AuthProvider } from '@/lib/auth/AuthContext';

const META = { requestId: 'req-test' };

const SAMPLE_SHOWTIMES: ShowtimeDto[] = [
  {
    id: 'st-open',
    movieId: 'mv-1',
    cinemaId: 'cin-1',
    auditoriumId: 'aud-1',
    startsAt: '2026-12-20T12:30:00Z', // 19:30 Asia/Ho_Chi_Minh
    endsAt: '2026-12-20T14:45:00Z',
    format: '2D',
    subtitleType: 'subtitled',
    state: 'on_sale',
    availableSeatsCount: 25,
    isSoldOut: false,
    movieTitle: 'Mai',
    cinemaName: 'Cinema Sài Gòn Center',
    auditoriumName: 'Phòng 01',
    minPriceVnd: 95000,
  },
  {
    id: 'st-soldout',
    movieId: 'mv-1',
    cinemaId: 'cin-1',
    auditoriumId: 'aud-1',
    startsAt: '2026-12-20T15:00:00Z', // 22:00 Asia/Ho_Chi_Minh
    endsAt: '2026-12-20T17:15:00Z',
    format: '2D',
    subtitleType: 'dubbed',
    state: 'on_sale',
    availableSeatsCount: 0,
    isSoldOut: true,
    movieTitle: 'Mai',
    cinemaName: 'Cinema Sài Gòn Center',
    auditoriumName: 'Phòng 01',
    minPriceVnd: 95000,
  },
  {
    id: 'st-draft',
    movieId: 'mv-1',
    cinemaId: 'cin-1',
    auditoriumId: 'aud-1',
    startsAt: '2026-12-20T07:00:00Z', // 14:00 Asia/Ho_Chi_Minh
    endsAt: '2026-12-20T09:15:00Z',
    format: 'IMAX',
    subtitleType: null,
    state: 'draft',
    availableSeatsCount: 0,
    isSoldOut: false,
    movieTitle: 'Mai',
    cinemaName: 'Cinema Sài Gòn Center',
    auditoriumName: 'Phòng 01',
    minPriceVnd: null,
  },
];

function makeSampleSeats(): SeatStateDto[] {
  const seats: SeatStateDto[] = [];
  for (let i = 1; i <= 10; i += 1) {
    seats.push({
      id: `seat-a-${i}`,
      row: 'A',
      number: i,
      type: 'standard',
      status: i === 9 ? 'sold' : i === 10 ? 'held' : 'available',
      priceVnd: 95000,
      couplePairId: null,
    });
  }
  seats.push(
    {
      id: 'seat-h-1',
      row: 'H',
      number: 1,
      type: 'couple',
      status: 'available',
      priceVnd: 200000,
      couplePairId: 'pair-1',
    },
    {
      id: 'seat-h-2',
      row: 'H',
      number: 2,
      type: 'couple',
      status: 'available',
      priceVnd: 200000,
      couplePairId: 'pair-1',
    },
  );
  return seats;
}

describe('TV3 Showtimes, Pricing, Seat Selection & Seat Holding', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(showtimesApi, 'listMovies').mockResolvedValue({
      data: [{ id: 'mv-1', title: 'Mai', durationMin: 131, ageRating: 'C18', status: 'active' }],
      meta: META,
    });
    vi.spyOn(showtimesApi, 'listCinemas').mockResolvedValue({
      data: [
        {
          id: 'cin-1',
          name: 'Cinema Sài Gòn Center',
          address: '65 Lê Lợi',
          city: 'Hồ Chí Minh',
          status: 'active',
        },
      ],
      meta: META,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders showtimes, sold-out and draft states, filters by cinema/date, and navigates to seat selection', async () => {
    const listSpy = vi
      .spyOn(showtimesApi, 'listShowtimes')
      .mockResolvedValue({ data: SAMPLE_SHOWTIMES, meta: META });

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter initialEntries={['/showtimes']}>
          <Routes>
            <Route path="/showtimes" element={<ShowtimesDiscoveryPage />} />
            <Route path="/booking/seats/:showtimeId" element={<div>Seat Page Target</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('19:30')).toBeInTheDocument();
    expect(screen.getByText('Còn 25 ghế')).toBeInTheDocument();
    expect(screen.getAllByText('95.000 ₫').length).toBeGreaterThanOrEqual(1);

    const soldOutBtn = screen.getByRole('button', { name: /22:00/i });
    expect(soldOutBtn).toBeDisabled();
    expect(soldOutBtn).toHaveTextContent('Hết vé');

    const draftBtn = screen.getByRole('button', { name: /14:00/i });
    expect(draftBtn).toBeDisabled();
    expect(draftBtn).toHaveTextContent('Chưa mở bán');

    // Filter by cinema
    fireEvent.change(screen.getByLabelText('Rạp chiếu'), { target: { value: 'cin-1' } });
    await waitFor(() =>
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ cinemaId: 'cin-1' })),
    );

    // Select open showtime and click "Chọn ghế"
    fireEvent.click(screen.getByRole('button', { name: /19:30/i }));
    const proceedBtn = screen.getByRole('button', { name: 'Chọn ghế' });
    expect(proceedBtn).toBeEnabled();
    fireEvent.click(proceedBtn);
    expect(await screen.findByText('Seat Page Target')).toBeInTheDocument();
  });

  it('enforces couple-seat pairing and max 8 physical seats in toggleSeatSelection', () => {
    const seats = makeSampleSeats();
    // Couple toggle selects BOTH members
    const coupleRes = toggleSeatSelection([], seats[10]!, seats);
    expect(coupleRes.error).toBeNull();
    expect(coupleRes.nextSeatIds).toEqual(['seat-h-1', 'seat-h-2']);

    // Selecting 7 single seats + trying to add 1 couple pair (2 seats -> 9 total) is rejected
    const sevenSingles = seats.slice(0, 7).map((s) => s.id);
    const overMaxRes = toggleSeatSelection(sevenSingles, seats[10]!, seats);
    expect(overMaxRes.nextSeatIds).toEqual(sevenSingles);
    expect(overMaxRes.error).toMatch(/Tối đa 8 ghế/);
  });

  it('requires authentication before creating a seat hold (Member-Only Booking)', async () => {
    const seats = makeSampleSeats();
    vi.spyOn(showtimesApi, 'getShowtimeById').mockResolvedValue({
      data: SAMPLE_SHOWTIMES[0]!,
      meta: META,
    });
    vi.spyOn(seatsApi, 'getShowtimeSeats').mockResolvedValue({ data: seats, meta: META });
    vi.spyOn(showtimesApi, 'quoteSeats').mockResolvedValue({
      data: {
        showtimeId: 'st-open',
        currency: 'VND',
        totalVnd: 95000,
        items: [{ seatId: 'seat-a-1', seatType: 'standard', unitPriceVnd: 95000 }],
      },
      meta: META,
    });
    const holdSpy = vi.spyOn(seatsApi, 'createSeatHold');

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter initialEntries={['/booking/seats/st-open']}>
          <Routes>
            <Route path="/booking/seats/:showtimeId" element={<SeatSelectionPage />} />
            <Route path="/login" element={<div>Login Gate</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const seatA1 = await screen.findByRole('button', { name: 'Ghế thường A1, Trống' });
    fireEvent.click(seatA1);
    expect(await screen.findByTestId('summary-total-vnd')).toHaveTextContent('95.000 ₫');

    const cta = screen.getByRole('button', { name: 'Đăng nhập để giữ ghế' });
    fireEvent.click(cta);
    expect(holdSpy).not.toHaveBeenCalled();
    expect(await screen.findByText('Login Gate')).toBeInTheDocument();
  });

  it('creates hold, displays server countdown, expires when timer ends, and navigates to checkout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const now = new Date('2026-12-20T10:00:00Z').getTime();
    vi.setSystemTime(now);

    const seats = makeSampleSeats();
    vi.spyOn(showtimesApi, 'getShowtimeById').mockResolvedValue({
      data: SAMPLE_SHOWTIMES[0]!,
      meta: META,
    });
    vi.spyOn(seatsApi, 'getShowtimeSeats').mockResolvedValue({ data: seats, meta: META });
    vi.spyOn(showtimesApi, 'quoteSeats').mockResolvedValue({
      data: {
        showtimeId: 'st-open',
        currency: 'VND',
        totalVnd: 400000,
        items: [
          { seatId: 'seat-h-1', seatType: 'couple', unitPriceVnd: 200000 },
          { seatId: 'seat-h-2', seatType: 'couple', unitPriceVnd: 200000 },
        ],
      },
      meta: META,
    });

    const holdExpiresAt = new Date(now + 10_000).toISOString();
    vi.spyOn(seatsApi, 'createSeatHold').mockResolvedValue({
      data: {
        id: 'hold-123',
        showtimeId: 'st-open',
        seatIds: ['seat-h-1', 'seat-h-2'],
        status: 'active',
        expiresAt: holdExpiresAt,
        totalVnd: 400000,
      },
      meta: META,
    });

    render(
      <AuthProvider
        initialUser={{ id: 'u1', fullName: 'Khách A', email: 'a@cinema.vn', role: 'customer' }}
      >
        <MemoryRouter initialEntries={['/booking/seats/st-open']}>
          <Routes>
            <Route path="/booking/seats/:showtimeId" element={<SeatSelectionPage />} />
            <Route path="/booking/checkout" element={<div>Checkout Target</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const coupleCapsule = await screen.findByRole('button', { name: 'Ghế đôi H1-H2, Trống' });
    fireEvent.click(coupleCapsule);
    expect(await screen.findByTestId('summary-total-vnd')).toHaveTextContent('400.000 ₫');

    fireEvent.click(screen.getByRole('button', { name: 'Giữ ghế & Tiếp tục' }));
    expect(await screen.findByTestId('hold-countdown')).toHaveTextContent('00:10');

    const checkoutBtn = screen.getByRole('button', { name: 'Tiếp tục thanh toán' });
    expect(checkoutBtn).toBeEnabled();

    await act(async () => {
      vi.advanceTimersByTime(11_000);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/đã hết hạn/i);

    vi.spyOn(seatsApi, 'createSeatHold').mockResolvedValue({
      data: {
        id: 'hold-456',
        showtimeId: 'st-open',
        seatIds: ['seat-h-1', 'seat-h-2'],
        status: 'active',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        totalVnd: 400000,
      },
      meta: META,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ghế đôi H1-H2, Trống' }));
    await screen.findByTestId('summary-total-vnd');
    fireEvent.click(screen.getByRole('button', { name: 'Giữ ghế & Tiếp tục' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục thanh toán' }));
    expect(await screen.findByText('Checkout Target')).toBeInTheDocument();
  });

  it('handles 409 seat-hold conflict by displaying error and refreshing seat map', async () => {
    const seats = makeSampleSeats();
    vi.spyOn(showtimesApi, 'getShowtimeById').mockResolvedValue({
      data: SAMPLE_SHOWTIMES[0]!,
      meta: META,
    });
    const seatsSpy = vi
      .spyOn(seatsApi, 'getShowtimeSeats')
      .mockResolvedValue({ data: seats, meta: META });
    vi.spyOn(showtimesApi, 'quoteSeats').mockResolvedValue({
      data: {
        showtimeId: 'st-open',
        currency: 'VND',
        totalVnd: 95000,
        items: [{ seatId: 'seat-a-1', seatType: 'standard', unitPriceVnd: 95000 }],
      },
      meta: META,
    });
    vi.spyOn(seatsApi, 'createSeatHold').mockRejectedValue(
      new ApiClientError(409, 'SEAT_UNAVAILABLE', 'Ghế A1 vừa được người khác giữ.'),
    );

    render(
      <AuthProvider
        initialUser={{ id: 'u1', fullName: 'Khách A', email: 'a@cinema.vn', role: 'customer' }}
      >
        <MemoryRouter initialEntries={['/booking/seats/st-open']}>
          <Routes>
            <Route path="/booking/seats/:showtimeId" element={<SeatSelectionPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Ghế thường A1, Trống' }));
    await screen.findByTestId('summary-total-vnd');
    fireEvent.click(screen.getByRole('button', { name: 'Giữ ghế & Tiếp tục' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ghế A1 vừa được người khác giữ.');
    expect(seatsSpy).toHaveBeenCalledTimes(2);
  });

  it('enforces authorization in AdminLayout and allows manager price updates in AdminShowtimesPage', async () => {
    vi.spyOn(showtimesApi, 'listShowtimes').mockResolvedValue({
      data: SAMPLE_SHOWTIMES,
      meta: META,
    });
    vi.spyOn(showtimesApi, 'getShowtimePrices').mockResolvedValue({
      data: [{ id: 'p1', showtimeId: 'st-open', seatType: 'standard', amountVnd: 95000 }],
      meta: META,
    });
    const upsertSpy = vi.spyOn(showtimesApi, 'upsertShowtimePrices').mockResolvedValue({
      data: [{ id: 'p1', showtimeId: 'st-open', seatType: 'standard', amountVnd: 105000 }],
      meta: META,
    });

    const { unmount } = render(
      <AuthProvider
        initialUser={{ id: 'c1', fullName: 'Customer', email: 'c@cinema.vn', role: 'customer' }}
      >
        <MemoryRouter initialEntries={['/admin/showtimes']}>
          <Routes>
            <Route path="/admin" element={<AdminLayout />}>
              <Route path="showtimes" element={<AdminShowtimesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(
      screen.getByRole('heading', { name: /Khu vực dành cho Nhân viên \/ Quản trị viên/i }),
    ).toBeInTheDocument();
    unmount();

    render(
      <AuthProvider
        initialUser={{
          id: 'm1',
          fullName: 'Manager Q1',
          email: 'm@cinema.vn',
          role: 'manager',
          cinemaId: 'cin-1',
        }}
      >
        <MemoryRouter initialEntries={['/admin/showtimes']}>
          <Routes>
            <Route path="/admin" element={<AdminLayout />}>
              <Route path="showtimes" element={<AdminShowtimesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect((await screen.findAllByText('Mai')).length).toBeGreaterThanOrEqual(1);
    const priceButtons = screen.getAllByRole('button', { name: 'Giá vé' });
    fireEvent.click(priceButtons[0]!);

    const stdInput = await screen.findByLabelText(/Giá ghế standard/i);
    fireEvent.change(stdInput, { target: { value: '105000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu giá vé' }));

    await waitFor(() =>
      expect(upsertSpy).toHaveBeenCalledWith('st-open', {
        prices: [{ seatType: 'standard', amountVnd: 105000 }],
      }),
    );
  });
});
