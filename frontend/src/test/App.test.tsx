import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers/AppProviders';
import { routes } from '@/app/router';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Frontend Application Shell Smoke Test', () => {
  it('renders the Stitch V3 home page with hero spotlight, quick booking bar, and movie sections', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('status=now_showing')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: 'mov-1',
                  title: 'Mai',
                  synopsis: 'Câu chuyện về Mai',
                  durationMin: 131,
                  ageRating: 'C18',
                  posterUrl: null,
                  backdropUrl: null,
                  formats: ['2D'],
                  isHot: true,
                  releaseDate: '2026-02-10',
                  status: 'now_showing',
                },
              ],
              meta: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'mov-2',
                title: 'Deadpool & Wolverine',
                synopsis: null,
                durationMin: 128,
                ageRating: 'C18',
                posterUrl: null,
                formats: ['2D'],
                releaseDate: '2026-12-25',
                status: 'coming_soon',
              },
            ],
            meta: { page: 1, pageSize: 6, total: 1, totalPages: 1 },
          }),
          { status: 200 },
        );
      }),
    );

    const router = createMemoryRouter(routes, {
      initialEntries: ['/'],
    });

    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(screen.getByText('PHIM NỔI BẬT')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: 'Mai' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Phim đang chiếu' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Phim sắp chiếu' })).toBeInTheDocument();
      expect(screen.getByLabelText('Phim')).toBeInTheDocument();
    });
  });

  it('renders the Not Found page for unknown routes', () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/unknown-route-404'],
    });

    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(
      screen.getByRole('heading', { name: /Không tìm thấy trang yêu cầu/i }),
    ).toBeInTheDocument();
  });

  it('renders reusable LoadingState and ErrorState feedback patterns', () => {
    render(
      <div>
        <LoadingState message="Đang tải suất chiếu..." />
        <ErrorState title="Lỗi kết nối" message="Không thể tải dữ liệu." />
      </div>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Đang tải suất chiếu...');
    expect(screen.getByRole('alert')).toHaveTextContent('Lỗi kết nối');
  });
});

