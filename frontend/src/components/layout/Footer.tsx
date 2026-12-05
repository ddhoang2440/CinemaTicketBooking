import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';

export interface FooterProps {
  compact?: boolean;
}

export function Footer({ compact = false }: FooterProps) {
  return (
    <footer className="w-full border-t border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
      <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 sm:py-10">
        {!compact && (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {/* Brand column */}
            <div className="space-y-3">
              <Link
                to="/"
                className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]"
              >
                <BrandLogo variant="on-dark" />
              </Link>
              <p className="max-w-xs text-sm text-[#FFF9F3]/75">
                Hệ thống đặt vé xem phim trực tuyến.
              </p>
            </div>

            {/* Explore column */}
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-[#F4B057]">Khám phá</h2>
              <ul className="mt-3 space-y-2 text-sm text-[#FFF9F3]/85">
                <li>
                  <Link to="/movies?status=now_showing" className="hover:text-[#F4B057]">
                    Phim đang chiếu
                  </Link>
                </li>
                <li>
                  <Link to="/movies?status=coming_soon" className="hover:text-[#F4B057]">
                    Phim sắp chiếu
                  </Link>
                </li>
                <li>
                  <Link to="/cinemas" className="hover:text-[#F4B057]">
                    Rạp chiếu
                  </Link>
                </li>
                <li>
                  <Link to="/showtimes" className="hover:text-[#F4B057]">
                    Lịch chiếu
                  </Link>
                </li>
              </ul>
            </div>

            {/* Support / Member column (Member-Only Booking) */}
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-[#F4B057]">Hỗ trợ</h2>
              <ul className="mt-3 space-y-2 text-sm text-[#FFF9F3]/85">
                <li>
                  <Link to="/my-tickets" className="hover:text-[#F4B057]">
                    Vé của tôi
                  </Link>
                </li>
                <li>
                  <Link to="/profile" className="hover:text-[#F4B057]">
                    Hồ sơ tài khoản
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-[#F4B057]">
                    Đăng nhập
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-[#F4B057]">
                    Đăng ký thành viên
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        )}

        <div
          className={
            compact
              ? 'flex flex-col items-center justify-between gap-2 text-xs text-[#FFF9F3]/75 sm:flex-row'
              : 'mt-8 flex flex-col items-center justify-between gap-2 border-t border-[#4A2B13] pt-6 text-xs text-[#FFF9F3]/75 sm:flex-row'
          }
        >
          <p>© 2026 CINEMAHUB</p>
          <p>
            Múi giờ hiển thị: <code>Asia/Ho_Chi_Minh</code> • Đơn vị tiền tệ: <code>VND</code>
          </p>
        </div>
      </div>
    </footer>
  );
}

