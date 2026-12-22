import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminCinemasPage } from '@/features/cinemas/pages/AdminCinemasPage';
import { MovieAutocompleteInput } from '@/features/movies/components/MovieAutocompleteInput';
import { MovieCard } from '@/features/movies/components/MovieCard';
import type { MovieAutocompleteItem, MovieDto } from '@/features/movies/api/moviesApi';
import { AdminMoviesPage } from '@/features/movies/pages/AdminMoviesPage';
import { AuthProvider } from '@/lib/auth/AuthContext';

const NOW_SHOWING_MOVIE: MovieDto = {
  id: '11111111-1111-4111-8111-111111111101',
  title: 'Đào, Phở và Piano — Bản Đặc Biệt',
  synopsis: 'Phim lịch sử Việt Nam.',
  durationMin: 100,
  ageRating: 'C13',
  posterUrl: 'https://cdn.cinema.local/dao-pho.jpg',
  backdropUrl: null,
  genre: 'Tình cảm, Tâm lý',
  director: 'Phi Tiến Sơn',
  cast: 'Doãn Quốc Đam, Cao Thị Thùy Linh',
  trailerUrl: null,
  formats: ['2D', 'IMAX'],
  isHot: true,
  releaseDate: '2026-02-18',
  status: 'now_showing',
};

const COMING_SOON_MOVIE: MovieDto = {
  id: '11111111-1111-4111-8111-111111111102',
  title: 'Deadpool & Wolverine',
  synopsis: 'Hành động hài.',
  durationMin: 128,
  ageRating: 'C18',
  posterUrl: null,
  backdropUrl: null,
  genre: 'Hành động, Hài',
  director: 'Shawn Levy',
  cast: 'Ryan Reynolds, Hugh Jackman',
  trailerUrl: null,
  formats: ['2D', '3D'],
  isHot: false,
  releaseDate: '2026-12-25',
  status: 'coming_soon',
};

const CINEMA_1 = {
  id: '22222222-2222-4222-8222-222222222201',
  name: 'Cinema Sài Gòn Center',
  address: '65 Lê Lợi, Quận 1',
  city: 'Hồ Chí Minh',
  latitude: 10.7731,
  longitude: 106.7009,
  status: 'active',
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(
  ui: React.ReactElement,
  role: 'admin' | 'manager' | 'customer' = 'admin',
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        initialUser={{
          id: 'u-tv2-test',
          fullName: 'Nguyễn Bá Quốc Học',
          email: 'hoc@cinema.vn',
          role,
        }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function AutocompleteHarness({
  onSelectMovie,
}: {
  onSelectMovie: (item: MovieAutocompleteItem) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <MovieAutocompleteInput
      id="test-autocomplete"
      value={value}
      onChange={setValue}
      onSelectMovie={onSelectMovie}
    />
  );
}

describe('CA-03 Component QA — MovieCard, Autocomplete & Admin Forms', () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchSpy.mockReset();
  });

  it('MovieCard renders lazy-loaded poster, HOT badge, full title without truncate, and role-accurate actions', () => {
    const { rerender } = render(
      <MemoryRouter>
        <MovieCard movie={NOW_SHOWING_MOVIE} />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', {
      name: `Áp phích phim ${NOW_SHOWING_MOVIE.title}`,
    });
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(screen.getByText('HOT')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem suất chiếu/i })).toBeInTheDocument();

    const headingLink = screen.getByRole('link', { name: NOW_SHOWING_MOVIE.title });
    expect(headingLink.className).not.toContain('truncate');

    rerender(
      <MemoryRouter>
        <MovieCard movie={COMING_SOON_MOVIE} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('HOT')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem chi tiết$/i })).toBeInTheDocument();
  });

  it('MovieAutocompleteInput supports Vietnamese query, keyboard ArrowDown/Enter/Escape, and clear button', async () => {
    const onSelectMovie = vi.fn();
    fetchSpy.mockImplementation(async () =>
      makeJsonResponse({
        data: [
          {
            id: NOW_SHOWING_MOVIE.id,
            title: NOW_SHOWING_MOVIE.title,
            posterUrl: NOW_SHOWING_MOVIE.posterUrl,
            ageRating: NOW_SHOWING_MOVIE.ageRating,
            status: NOW_SHOWING_MOVIE.status,
          },
        ],
        meta: { requestId: 'req-ac' },
      }),
    );

    renderWithProviders(<AutocompleteHarness onSelectMovie={onSelectMovie} />);

    const input = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Đào' } });

    const option = await screen.findByRole('option', {
      name: /Đào, Phở và Piano — Bản Đặc Biệt/i,
    });
    expect(option).toBeInTheDocument();

    // Keyboard navigation: ArrowDown selects first option, Enter confirms selection
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(option).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelectMovie).toHaveBeenCalledWith(
      expect.objectContaining({ id: NOW_SHOWING_MOVIE.id }),
    );

    // Reopen and close with Escape
    fireEvent.focus(input);
    await screen.findByRole('listbox', { name: 'Gợi ý phim' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Gợi ý phim' })).not.toBeInTheDocument();

    // Clear button resets input
    fireEvent.click(screen.getByRole('button', { name: 'Xóa từ khóa tìm kiếm' }));
    expect(input).toHaveValue('');
  });

  it('AdminMoviesPage prefills W3 fields on edit, archives movie after confirmation, and surfaces 403 error', async () => {
    let shouldFailUpdate = false;
    let lastPatchBody: Record<string, unknown> | null = null;
    let deletedMovieId: string | null = null;

    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(url);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (parsed.pathname.endsWith('/movies') && method === 'GET') {
        return makeJsonResponse({
          data: [NOW_SHOWING_MOVIE],
          meta: { page: 1, pageSize: 20, total: 1, totalPages: 1, requestId: 'req-m-list' },
        });
      }

      if (parsed.pathname.endsWith(`/movies/${NOW_SHOWING_MOVIE.id}`) && method === 'PATCH') {
        if (shouldFailUpdate) {
          return makeJsonResponse(
            {
              error: { code: 'FORBIDDEN', message: 'Bạn không có quyền sửa phim.' },
              meta: { requestId: 'req-403' },
            },
            403,
          );
        }
        lastPatchBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return makeJsonResponse({
          data: { ...NOW_SHOWING_MOVIE, ...lastPatchBody },
          meta: { requestId: 'req-m-patch' },
        });
      }

      if (parsed.pathname.endsWith(`/movies/${NOW_SHOWING_MOVIE.id}`) && method === 'DELETE') {
        deletedMovieId = NOW_SHOWING_MOVIE.id;
        return makeJsonResponse(null, 204);
      }

      return makeJsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithProviders(<AdminMoviesPage />, 'admin');

    // Table shows HOT badge and genre
    expect(await screen.findByText('HOT')).toBeInTheDocument();
    expect(screen.getByText('Tình cảm, Tâm lý')).toBeInTheDocument();

    // Edit modal prefills W3 fields
    fireEvent.click(screen.getByRole('button', { name: `Sửa phim ${NOW_SHOWING_MOVIE.title}` }));
    expect(screen.getByRole('heading', { name: 'Cập nhật thông tin phim' })).toBeInTheDocument();
    expect(screen.getByLabelText('Thể loại')).toHaveValue('Tình cảm, Tâm lý');
    expect(screen.getByLabelText('Đạo diễn')).toHaveValue('Phi Tiến Sơn');
    expect(screen.getByLabelText('Gắn nhãn phim HOT')).toBeChecked();

    fireEvent.change(screen.getByLabelText('Thể loại'), {
      target: { value: 'Lịch sử, Tình cảm' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(lastPatchBody).toMatchObject({
        genre: 'Lịch sử, Tình cảm',
        director: 'Phi Tiến Sơn',
        isHot: true,
        formats: ['2D', 'IMAX'],
      });
    });

    // Server error (403) displays alert inside edit modal
    shouldFailUpdate = true;
    fireEvent.click(screen.getByRole('button', { name: `Sửa phim ${NOW_SHOWING_MOVIE.title}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Bạn không có quyền sửa phim.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }));

    // Archive flow with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: `Ẩn phim ${NOW_SHOWING_MOVIE.title}` }));
    expect(screen.getByRole('heading', { name: 'Xác nhận ẩn phim' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận ẩn' }));

    await waitFor(() => {
      expect(deletedMovieId).toBe(NOW_SHOWING_MOVIE.id);
    });
  });

  it('AdminCinemasPage validates paired coordinates and submits PATCH when editing a cinema', async () => {
    let lastCinemaPatch: Record<string, unknown> | null = null;

    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(url);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (parsed.pathname.endsWith('/cinemas') && method === 'GET') {
        return makeJsonResponse({
          data: [CINEMA_1],
          meta: { page: 1, pageSize: 100, total: 1, totalPages: 1, requestId: 'req-c-list' },
        });
      }

      if (parsed.pathname.endsWith(`/cinemas/${CINEMA_1.id}/auditoriums`)) {
        return makeJsonResponse({ data: [], meta: { requestId: 'req-c-aud' } });
      }

      if (parsed.pathname.endsWith(`/cinemas/${CINEMA_1.id}`) && method === 'PATCH') {
        lastCinemaPatch = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return makeJsonResponse({
          data: { ...CINEMA_1, ...lastCinemaPatch },
          meta: { requestId: 'req-c-patch' },
        });
      }

      return makeJsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithProviders(<AdminCinemasPage />, 'admin');

    const editBtn = await screen.findByRole('button', { name: /Sửa rạp đang chọn/i });
    fireEvent.click(editBtn);

    expect(screen.getByRole('heading', { name: 'Cập nhật cụm rạp' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vĩ độ (Latitude)')).toHaveValue('10.7731');
    expect(screen.getByLabelText('Kinh độ (Longitude)')).toHaveValue('106.7009');

    // Half-populated coordinate -> validation error
    fireEvent.change(screen.getByLabelText('Kinh độ (Longitude)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(
      await screen.findByText('Vĩ độ và kinh độ phải nhập đủ cả hai hoặc cùng để trống'),
    ).toBeInTheDocument();

    // Valid paired coordinate -> PATCH request with numbers
    fireEvent.change(screen.getByLabelText('Kinh độ (Longitude)'), {
      target: { value: '106.705' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(lastCinemaPatch).toMatchObject({
        name: CINEMA_1.name,
        latitude: 10.7731,
        longitude: 106.705,
      });
    });
  });
});
