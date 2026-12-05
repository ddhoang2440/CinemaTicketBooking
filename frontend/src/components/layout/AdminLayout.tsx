import { BarChart3, CalendarClock, Film, LogOut, MapPin, Menu, ScanLine, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { useAuth, type AuthUser } from '@/lib/auth/AuthContext';
import { cn } from '@/lib/utils/cn';

export interface AdminLayoutProps {
  user?: AuthUser | null;
  onLogout?: () => void;
  children?: ReactNode;
}

const ADMIN_NAV = [
  { label: 'Soát vé QR', to: '/admin/checkins', icon: ScanLine, roles: ['staff', 'manager', 'admin'] },
  { label: 'Lịch chiếu & Giá vé', to: '/admin/showtimes', icon: CalendarClock, roles: ['staff', 'manager', 'admin'] },
  { label: 'Quản lý Phim', to: '/admin/movies', icon: Film, roles: ['manager', 'admin'] },
  { label: 'Rạp & Phòng chiếu', to: '/admin/cinemas', icon: MapPin, roles: ['manager', 'admin'] },
  { label: 'Báo cáo doanh thu', to: '/admin/reports', icon: BarChart3, roles: ['manager', 'admin'] },
] as const;

export function AdminLayout({ user: userProp, onLogout, children }: AdminLayoutProps) {
  const auth = useAuth();
  const user = userProp !== undefined ? userProp : auth.user;
  const handleLogout = onLogout ?? auth.logout;
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const role = user?.role ?? 'staff';
  const visibleNav = ADMIN_NAV.filter((item) => (item.roles as readonly string[]).includes(role));

  return (
    <div className="flex min-h-screen flex-col bg-[#FFF9F3] text-[#261305]">
      <header className="sticky top-0 z-50 w-full border-b border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Đóng thanh bên' : 'Mở thanh bên'}
              aria-expanded={sidebarOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#4A2B13] text-[#FFF9F3] md:hidden"
            >
              {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]">
              <BrandLogo variant="on-dark" />
            </Link>
            <span className="hidden rounded border border-[#F4B057]/40 bg-[#371E0B] px-2 py-0.5 text-xs font-semibold uppercase text-[#F4B057] sm:inline-block">
              {role}
            </span>
          </div>

          <div className="flex items-center gap-3 text-sm">
            {user && <span className="hidden text-[#FFF9F3]/85 sm:inline">{user.fullName}</span>}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#FFF9F3]/35 px-3 text-xs font-semibold text-[#FFF9F3] hover:bg-[#FFF9F3] hover:text-[#261305]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1280px] flex-1">
        <aside
          aria-label="Điều hướng vận hành"
          className={cn(
            'w-64 shrink-0 border-r border-[#E5D2BC] bg-[#F2DFCA]/45 p-4 md:block',
            sidebarOpen ? 'block' : 'hidden',
          )}
        >
          <nav className="flex flex-col gap-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors',
                    active
                      ? 'bg-[#261305] font-semibold text-[#FFF9F3]'
                      : 'font-medium text-[#261305] hover:bg-[#E5D2BC]/70',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}

