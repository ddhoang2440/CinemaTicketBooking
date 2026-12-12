import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { FeaturePendingPage } from '@/components/feedback/FeaturePendingPage';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { BookingLayout } from '@/components/layout/BookingLayout';
import { MainLayout } from '@/components/layout/MainLayout';
import { BookingResultPage, CheckoutPage, RequireAuth } from '@/features/bookings';
import { PaymentPage } from '@/features/payments';
import { MyTicketsPage, TicketDetailPage } from '@/features/tickets';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'movies', element: <FeaturePendingPage title="Danh sách Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Hệ thống Rạp chiếu" owner="TV2" /> },
      { path: 'showtimes', element: <FeaturePendingPage title="Lịch chiếu phim" owner="TV3" /> },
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
      { path: 'profile', element: <FeaturePendingPage title="Hồ sơ tài khoản" owner="TV1" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <AuthLayout />,
    children: [
      { path: 'login', element: <FeaturePendingPage title="Đăng nhập thành viên" owner="TV1" /> },
      { path: 'register', element: <FeaturePendingPage title="Đăng ký thành viên" owner="TV1" /> },
      {
        path: 'verify-email',
        element: <FeaturePendingPage title="Xác thực email OTP" owner="TV1" />,
      },
    ],
  },
  {
    element: <BookingLayout />,
    children: [
      { path: 'booking/seats', element: <FeaturePendingPage title="Chọn ghế ngồi" owner="TV3" /> },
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
      { index: true, element: <FeaturePendingPage title="Bảng điều khiển vận hành" owner="TV5" /> },
      { path: 'checkins', element: <FeaturePendingPage title="Soát vé QR" owner="TV5" /> },
      {
        path: 'showtimes',
        element: <FeaturePendingPage title="Quản lý Lịch chiếu & Giá vé" owner="TV3" />,
      },
      { path: 'movies', element: <FeaturePendingPage title="Quản lý Phim" owner="TV2" /> },
      {
        path: 'cinemas',
        element: <FeaturePendingPage title="Quản lý Rạp & Phòng chiếu" owner="TV2" />,
      },
      {
        path: 'reports',
        element: <FeaturePendingPage title="Báo cáo Doanh thu & Lấp đầy" owner="TV5" />,
      },
    ],
  },
];

export const appRouter = createBrowserRouter(routes);
