import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { LoadingState } from '@/components/feedback/LoadingState';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { BookingLayout } from '@/components/layout/BookingLayout';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  ForgotPasswordPage,
  LoginPage,
  ProfilePage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth';
import { BookingResultPage, CheckoutPage, RequireAuth } from '@/features/bookings';
import { PaymentPage } from '@/features/payments';
import { SeatSelectionPage } from '@/features/seats';
import { AdminShowtimesPage, ShowtimesDiscoveryPage } from '@/features/showtimes';
import { MyTicketsPage, TicketDetailPage } from '@/features/tickets';

const CheckinPage = lazy(() =>
  import('@/features/checkins/CheckinPage').then((m) => ({ default: m.CheckinPage })),
);
const ReportsDashboardPage = lazy(() =>
  import('@/features/reports/ReportsDashboardPage').then((m) => ({
    default: m.ReportsDashboardPage,
  })),
);
const StaffManagementPage = lazy(() =>
  import('@/features/reports/StaffManagementPage').then((m) => ({
    default: m.StaffManagementPage,
  })),
);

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
        <div className="mx-auto min-h-[60vh] max-w-[1280px] px-4 py-12 sm:px-6">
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
      { path: 'showtimes', element: <ShowtimesDiscoveryPage /> },
      {
        path: 'my-tickets',
        element: (
          <RequireAuth>
            <MyTicketsPage />
          </RequireAuth>
        ),
      },
      {
        path: 'my-tickets/:bookingId',
        element: (
          <RequireAuth>
            <TicketDetailPage />
          </RequireAuth>
        ),
      },
      { path: 'profile', element: <ProfilePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <AuthLayout />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'verify-email', element: <VerifyEmailPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <BookingLayout />,
    children: [
      { path: 'booking/seats', element: <SeatSelectionPage /> },
      { path: 'booking/seats/:showtimeId', element: <SeatSelectionPage /> },
    ],
  },
  {
    element: <BookingLayout currentStep="checkout" />,
    children: [
      {
        path: 'booking/checkout',
        element: (
          <RequireAuth>
            <CheckoutPage />
          </RequireAuth>
        ),
      },
      {
        path: 'booking/payment/:paymentId',
        element: (
          <RequireAuth>
            <PaymentPage />
          </RequireAuth>
        ),
      },
    ],
  },
  {
    element: <BookingLayout currentStep="result" />,
    children: [
      {
        path: 'booking/result',
        element: (
          <RequireAuth>
            <BookingResultPage />
          </RequireAuth>
        ),
      },
    ],
  },
  {
    path: 'admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <Navigate to="/admin/checkins" replace /> },
      {
        path: 'checkins',
        element: (
          <Suspense fallback={<LoadingState />}>
            <CheckinPage />
          </Suspense>
        ),
      },
      { path: 'showtimes', element: <AdminShowtimesPage /> },
      { path: 'movies', element: withRouteSuspense(<AdminMoviesPage />) },
      { path: 'cinemas', element: withRouteSuspense(<AdminCinemasPage />) },
      {
        path: 'reports',
        element: (
          <Suspense fallback={<LoadingState />}>
            <ReportsDashboardPage />
          </Suspense>
        ),
      },
      {
        path: 'staff',
        element: (
          <Suspense fallback={<LoadingState />}>
            <StaffManagementPage />
          </Suspense>
        ),
      },
    ],
  },
];

export const appRouter = createBrowserRouter(routes);