import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { FeaturePendingPage } from '@/components/feedback/FeaturePendingPage';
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

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'movies', element: <FeaturePendingPage title="Danh sách Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Hệ thống Rạp chiếu" owner="TV2" /> },
      { path: 'showtimes', element: <FeaturePendingPage title="Lịch chiếu phim" owner="TV3" /> },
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
      { path: 'movies', element: <FeaturePendingPage title="Quản lý Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Quản lý Rạp & Phòng chiếu" owner="TV2" /> },
      { path: 'reports', element: <FeaturePendingPage title="Báo cáo Doanh thu & Lấp đầy" owner="TV5" /> },
    ],
  },
];

export const appRouter = createBrowserRouter(routes);
