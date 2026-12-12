import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { FeaturePendingPage } from '@/components/feedback/FeaturePendingPage';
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
import { SeatSelectionPage } from '@/features/seats';
import { AdminShowtimesPage, ShowtimesDiscoveryPage } from '@/features/showtimes';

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

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'movies', element: <FeaturePendingPage title="Danh sách Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Hệ thống Rạp chiếu" owner="TV2" /> },
      { path: 'showtimes', element: <ShowtimesDiscoveryPage /> },
      { path: 'my-tickets', element: <FeaturePendingPage title="Vé của tôi" owner="TV4" /> },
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
      { path: 'booking/checkout', element: <FeaturePendingPage title="Thanh toán đặt vé" owner="TV4" /> },
      { path: 'booking/result', element: <FeaturePendingPage title="Kết quả đặt vé" owner="TV4" /> },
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
      { path: 'movies', element: <FeaturePendingPage title="Quản lý Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Quản lý Rạp & Phòng chiếu" owner="TV2" /> },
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
