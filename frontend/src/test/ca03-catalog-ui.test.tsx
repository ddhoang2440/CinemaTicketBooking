import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminCinemasPage, CinemasPage } from '@/features/cinemas';
import { AdminMoviesPage, MovieDetailPage, MovieListingPage } from '@/features/movies';
import { AuthProvider } from '@/lib/auth/AuthContext';

const MOVIE_1 = {
  id: '11111111-1111-4111-8111-111111111101',
  title: 'Đào, Phở và Piano',
  synopsis: 'Phim lịch sử Việt Nam.',
  durationMin: 100,
  ageRating: 'C13',
  posterUrl: null,
  releaseDate: '2026-11-01',
  status: 'now_showing',
};

const MOVIE_2 = {
  id: '11111111-1111-4111-8111-111111111102',
  title: 'Dune: Hành Tinh Cát IMAX',
  synopsis: 'Khoa học viễn tưởng.',
  durationMin: 166,
  ageRating: 'C13',
  posterUrl: null,
  releaseDate: '2026-12-20',
  status: 'coming_soon',
};

const CINEMA_1 = {
  id: '22222222-2222-4222-8222-222222222201',
  name: 'CINEMAHUB Nguyễn Du',
  address: '116 Nguyễn Du, Quận 1',
  city: 'TP.HCM',
  status: 'active',
};

const AUDITORIUM_1 = {
  id: '33333333-3333-4333-8333-333333333301',
  cinemaId: CINEMA_1.id,
  name: 'Phòng IMAX 01',
  totalSeats: 120,
  supportedFormats: ['2D', 'IMAX'],
  status: 'active',
};

const SEATS_1 = [
  {
    seatId: '55555555-5555-4555-8555-555555555501',
    row: 'A',
    number: 1,
    seatType: 'standard',
    couplePairId: null,
    isActive: true,
  },
  {
    seatId: '55555555-5555-4555-8555-555555555502',
    row: 'H',
    number: 1,
    seatType: 'couple',
    couplePairId: '44444444-4444-4444-8444-444444444401',
    isActive: true,
  },
  {
    seatId: '55555555-5555-4555-8555-555555555503',
    row: 'H',
    number: 2,
    seatType: 'couple',
    couplePairId: '44444444-4444-4444-8444-444444444401',
    isActive: true,
  },
];

const SHOWTIME_1 = {
  id: '66666666-6666-4666-8666-666666666601',
  movieId: MOVIE_1.id,
  cinemaId: CINEMA_1.id,
  auditoriumId: AUDITORIUM_1.id,
  startsAt: '2026-12-20T12:30:00.000Z',
  endsAt: '2026-12-20T14:10:00.000Z',
  format: 'IMAX',
  state: 'on_sale',
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(
  ui: React.ReactElement,
  initialEntries: string[] = ['/'],
  role: 'customer' | 'admin' | 'manager' = 'customer',
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        initialUser={{
          id: 'u-test',
          fullName: 'Nguyễn Bá Quốc Học',
          email: 'hoc@cinema.vn',
          role,
        }}
      >
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('CA-03 — Movies, Cinemas & Admin Catalog UI (SCRUM-43 & SCRUM-53)', () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(url);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (parsed.pathname.endsWith('/movies/autocomplete')) {
        const q = (parsed.searchParams.get('q') ?? '').toLowerCase();
        const matches = [MOVIE_1, MOVIE_2]
          .filter((m) => m.title.toLowerCase().includes(q))
          .map((m) => ({
            id: m.id,
            title: m.title,
            posterUrl: m.posterUrl,
            ageRating: m.ageRating,
            status: m.status,
          }));
        return makeJsonResponse({ data: matches, meta: { requestId: 'req-auto' } });
      }

      if (parsed.pathname.endsWith(`/movies/${MOVIE_1.id}`) && method === 'GET') {
        return makeJsonResponse({ data: MOVIE_1, meta: { requestId: 'req-detail' } });
      }

      if (parsed.pathname.endsWith(`/movies/${MOVIE_1.id}`) && method === 'DELETE') {
        return makeJsonResponse(null, 204);
      }

      if (parsed.pathname.endsWith('/movies') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return makeJsonResponse(
          {
            data: { id: '11111111-1111-4111-8111-111111111199', ...body },
            meta: { requestId: 'req-create' },
          },
          201,
        );
      }

      if (parsed.pathname.endsWith('/movies') && method === 'GET') {
        const status = parsed.searchParams.get('status');
        const list =
          status === 'coming_soon' ? [MOVIE_2] : status === 'now_showing' ? [MOVIE_1] : [MOVIE_1, MOVIE_2];
        return makeJsonResponse({
          data: list,
          meta: { page: 1, pageSize: 12, total: list.length, totalPages: 1, requestId: 'req-list' },
        });
      }

      if (parsed.pathname.endsWith(`/cinemas/${CINEMA_1.id}/auditoriums`)) {
        return makeJsonResponse({ data: [AUDITORIUM_1], meta: { requestId: 'req-aud' } });
      }

      if (parsed.pathname.endsWith(`/auditoriums/${AUDITORIUM_1.id}/seats`)) {
        return makeJsonResponse({ data: SEATS_1, meta: { requestId: 'req-seats' } });
      }

      if (parsed.pathname.endsWith('/cinemas') && method === 'GET') {
        return makeJsonResponse({
          data: [CINEMA_1],
          meta: { page: 1, pageSize: 50, total: 1, totalPages: 1, requestId: 'req-cinemas' },
        });
      }

      if (parsed.pathname.endsWith('/showtimes')) {
        return makeJsonResponse({ data: [SHOWTIME_1], meta: { requestId: 'req-st' } });
      }

      return makeJsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchSpy.mockReset();
  });

  it('MovieListingPage renders movies, filters by SCRUM-43 params, and shows Vietnamese autocomplete (SCRUM-53)', async () => {
    renderWithProviders(<MovieListingPage />, ['/movies']);

    expect(await screen.findByRole('heading', { name: 'Danh sách phim' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Đào, Phở và Piano' })).toBeInTheDocument();

    // SCRUM-53: Type Vietnamese query with diacritics into autocomplete
    const searchInput = screen.getByLabelText('Tìm tên phim');
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Đào' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox', { name: 'Gợi ý phim' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /Đào, Phở và Piano/i })).toBeInTheDocument();
    });

    // SCRUM-53: Empty autocomplete state
    fireEvent.change(searchInput, { target: { value: 'Không Tồn Tại' } });
    await waitFor(() => {
      expect(screen.getByText(/Không tìm thấy gợi ý phù hợp/i)).toBeInTheDocument();
    });

    // SCRUM-43: Apply format + time slot + cinema filter
    fireEvent.change(screen.getByLabelText('Định dạng'), { target: { value: 'IMAX' } });
    fireEvent.change(screen.getByLabelText('Khung giờ chiếu'), { target: { value: 'evening' } });

    await waitFor(() => {
      const calls = fetchSpy.mock.calls.map(([u]) => String(u));
      expect(
        calls.some((u) => u.includes('format=IMAX') && u.includes('timeFrom=17%3A00') && u.includes('timeTo=21%3A00')),
      ).toBe(true);
    });

    // Switch tab to Phim sắp chiếu
    fireEvent.click(screen.getByRole('tab', { name: 'Phim sắp chiếu' }));
    expect(await screen.findByRole('heading', { name: 'Dune: Hành Tinh Cát IMAX' })).toBeInTheDocument();
  });

  it('MovieDetailPage renders movie metadata and enables Chọn ghế only after selecting a showtime', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/movies/:movieId" element={<MovieDetailPage />} />
      </Routes>,
      [`/movies/${MOVIE_1.id}`],
    );

    expect(await screen.findByRole('heading', { name: 'Đào, Phở và Piano' })).toBeInTheDocument();

    const selectSeatsBtn = screen.getByRole('button', { name: 'Chọn ghế' });
    expect(selectSeatsBtn).toBeDisabled();

    const showtimeBtn = await screen.findByRole('button', { name: /19:30/i });
    fireEvent.click(showtimeBtn);
    expect(selectSeatsBtn).toBeEnabled();
  });

  it('CinemasPage lists cinemas and expands auditoriums on click', async () => {
    renderWithProviders(<CinemasPage />, ['/cinemas']);

    expect(await screen.findByRole('heading', { name: 'CINEMAHUB Nguyễn Du' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Phòng chiếu/i }));
    expect(await screen.findByText('Phòng IMAX 01')).toBeInTheDocument();
  });

  it('AdminMoviesPage validates form input with Zod and submits new movie', async () => {
    renderWithProviders(<AdminMoviesPage />, ['/admin/movies'], 'admin');

    expect(await screen.findByText('Đào, Phở và Piano')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Thêm phim mới/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phim' }));

    expect(await screen.findByText('Vui lòng nhập tên phim')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Tên phim *'), { target: { value: 'Lật Mặt 8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phim' }));

    expect(await screen.findByText(/Đã thêm phim mới "Lật Mặt 8"/i)).toBeInTheDocument();
  });

  it('AdminCinemasPage displays CA-04 physical seat map with couple pair count', async () => {
    renderWithProviders(<AdminCinemasPage />, ['/admin/cinemas'], 'admin');

    expect(await screen.findByText('Phòng IMAX 01')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Xem sơ đồ ghế/i }));

    expect(await screen.findByText(/1 cặp ghế đôi/i)).toBeInTheDocument();
    expect(screen.getByText('H1')).toBeInTheDocument();
    expect(screen.getByText('H2')).toBeInTheDocument();
  });
});
