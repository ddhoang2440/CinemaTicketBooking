import { createBrowserRouter, Link, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/App';
import { PageContainer } from '@/components/common/PageContainer';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { BookingLayout } from '@/components/layout/BookingLayout';
import { MainLayout } from '@/components/layout/MainLayout';

function FeaturePendingPage({ title, owner }: { title: string; owner: string }) {
  return (
    <PageContainer>
      <div className="rounded-xl border border-[#D7C4B0] bg-[#F2DFCA]/45 p-6 text-[#261305]">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#9A4600]">{owner}</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-[#5C4433]">
          Trang nghiệp vụ này đang được thành viên phụ trách ({owner}) hoàn thiện trên cùng nền tảng
          Shared Layout &amp; Design System CINEMAHUB.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
        >
          Về trang chủ
        </Link>
      </div>
    </PageContainer>
  );
}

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
      { path: 'movies', element: <FeaturePendingPage title="Quản lý Phim" owner="TV2" /> },
      { path: 'cinemas', element: <FeaturePendingPage title="Quản lý Rạp & Phòng chiếu" owner="TV2" /> },
      { path: 'reports', element: <FeaturePendingPage title="Báo cáo Doanh thu & Lấp đầy" owner="TV5" /> },
    ],
  },
];

export const appRouter = createBrowserRouter(routes);
