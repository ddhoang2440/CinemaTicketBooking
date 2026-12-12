import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { FeaturePendingPage } from '@/components/feedback/FeaturePendingPage';
import { LoadingState } from '@/components/feedback/LoadingState';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { BookingLayout } from '@/components/layout/BookingLayout';
import { MainLayout } from '@/components/layout/MainLayout';

// SCRUM-35: Route-level code splitting with React.lazy() to keep initial bundle <= 250KB gzip
const MovieListingPage = lazy(() =>
  import('@/features/movies/pages/MovieListingPage').then((m) => ({ default: m.MovieListingPage })),
);
const MovieDetailPage = lazy(() =>
  import('@/features/movies/pages/MovieDetailPage').then((m) => ({ default: m.MovieDetailPage })),
);
const AdminMoviesPage = lazy(() =>
  import('@/features/movies/pages/AdminMoviesPage').then((m) => ({ default: m.AdminMoviesPage })),
);
const CinemasPage = lazy(() =>
  import('@/features/cinemas/pages/CinemasPage').then((m) => ({ default: m.CinemasPage })),
);
const AdminCinemasPage = lazy(() =>
  import('@/features/cinemas/pages/AdminCinemasPage').then((m) => ({ default: m.AdminCinemasPage })),
);

function withRouteSuspense(element: ReactNode) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
          <LoadingState message="Đang tải trang..." />
        </div>
      }
    >
      {element}
    </Suspense>
  );
}

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'movies', element: withRouteSuspense(<MovieListingPage />) },
      { path: 'movies/:movieId', element: withRouteSuspense(<MovieDetailPage />) },
      { path: 'cinemas', element: withRouteSuspense(<CinemasPage />) },
      { path: 'showtimes', element: <FeaturePendingPage title="Lịch chiếu phim" owner="TV3" /> },
      { path: 'my-tickets', element: <FeaturePendingPage title="Vé của tôi" owner="TV4" /> },
      { path: 'profile', element: <FeaturePendingPage title="Hồ sơ tài khoản" owner="TV1" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <AuthLayout />,
    children: [
      { path: 'login', element: <FeaturePendingPage title="Đăng nhập thành viên" owner="TV1" /> },
      { path: 'register', element: <FeaturePendingPage title="Đăng ký thành viên" owner="TV1" /> },
      { path: 'verify-email', element: <FeaturePendingPage title="Xác thực email OTP" owner="TV1" /> },
    ],
  },
  {
    element: <BookingLayout />,
    children: [
      { path: 'booking/seats', element: <FeaturePendingPage title="Chọn ghế ngồi" owner="TV3" /> },
      { path: 'booking/checkout', element: <FeaturePendingPage title="Thanh toán đặt vé" owner="TV4" /> },
      { path: 'booking/result', element: <FeaturePendingPage title="Kết quả đặt vé" owner="TV4" /> },
    ],
  },
  {
    path: 'admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <FeaturePendingPage title="Bảng điều khiển vận hành" owner="TV5" /> },
      { path: 'checkins', element: <FeaturePendingPage title="Soát vé QR" owner="TV5" /> },
      { path: 'showtimes', element: <FeaturePendingPage title="Quản lý Lịch chiếu & Giá vé" owner="TV3" /> },
      { path: 'movies', element: withRouteSuspense(<AdminMoviesPage />) },
      { path: 'cinemas', element: withRouteSuspense(<AdminCinemasPage />) },
      { path: 'reports', element: <FeaturePendingPage title="Báo cáo Doanh thu & Lấp đầy" owner="TV5" /> },
    ],
  },
];

export const appRouter = createBrowserRouter(routes);
