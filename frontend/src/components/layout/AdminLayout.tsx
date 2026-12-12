import {
  BarChart3,
  CalendarClock,
  ChevronRight,
  Film,
  LogOut,
  MapPin,
  Menu,
  ScanLine,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { LoadingState } from '@/components/feedback/LoadingState';
import { useAuth, type AuthUser } from '@/lib/auth/useAuth';
import { cn } from '@/lib/utils/cn';

export interface AdminLayoutProps {
  user?: AuthUser | null;
  onLogout?: () => void;
  children?: ReactNode;
}

interface NavItem {
  label: string;
  to: string;
  icon: typeof ScanLine;
  roles: readonly string[];
}

interface NavGroup {
  groupLabel: string;
  items: readonly NavItem[];
}

const ADMIN_NAV_GROUPS: readonly NavGroup[] = [
  {
    groupLabel: 'VẬN HÀNH',
    items: [
      {
        label: 'Lịch chiếu & Giá vé',
        to: '/admin/showtimes',
        icon: CalendarClock,
        roles: ['staff', 'manager', 'admin'],
      },
      {
        label: 'Soát vé QR',
        to: '/admin/checkins',
        icon: ScanLine,
        roles: ['staff', 'manager', 'admin'],
      },
    ],
  },
  {
    groupLabel: 'NỘI DUNG & RẠP',
    items: [
      {
        label: 'Quản lý Phim',
        to: '/admin/movies',
        icon: Film,
        roles: ['manager', 'admin'],
      },
      {
        label: 'Rạp & Phòng chiếu',
        to: '/admin/cinemas',
        icon: MapPin,
        roles: ['manager', 'admin'],
      },
    ],
  },
  {
    groupLabel: 'BÁO CÁO & NHÂN SỰ',
    items: [
      {
        label: 'Báo cáo doanh thu',
        to: '/admin/reports',
        icon: BarChart3,
        roles: ['manager', 'admin'],
      },
      {
        label: 'Nhân viên rạp',
        to: '/admin/staff',
        icon: Users,
        roles: ['manager', 'admin'],
      },
    ],
  },
];

function getActivePageMeta(pathname: string): { group: string; title: string } {
  if (pathname.startsWith('/admin/checkins')) {
    return { group: 'VẬN HÀNH', title: 'Kiểm soát vé QR' };
  }
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname.startsWith(item.to)) {
        return { group: group.groupLabel, title: item.label };
      }
    }
  }
  return { group: 'VẬN HÀNH', title: 'Bảng điều khiển' };
}

export function AdminLayout({ user: userProp, onLogout, children }: AdminLayoutProps) {
  const auth = useAuth();
  const user = userProp !== undefined ? userProp : auth.user;
  const handleLogout = onLogout ?? auth.logout;
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const role = user?.role;
  const isAuthorizedStaff = role === 'staff' || role === 'manager' || role === 'admin';
  const visibleGroups = isAuthorizedStaff
    ? ADMIN_NAV_GROUPS.map((g) => ({
        groupLabel: g.groupLabel,
        items: g.items.filter((item) => item.roles.includes(role)),
      })).filter((g) => g.items.length > 0)
    : [];

  const activeMeta = getActivePageMeta(location.pathname);

  if (userProp === undefined && auth.isRestoringSession) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-[#1F2933]">
        <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-6 py-12">
          <LoadingState message="Đang khôi phục phiên quản trị..." />
        </main>
      </div>
    );
  }

  if (!isAuthorizedStaff) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-[#1F2933]">
        <header className="flex h-16 items-center justify-between border-b border-[#E5E7EB] bg-[#20252B] px-6 text-white">
          <Link
            to="/"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A65D42]"
          >
            <BrandLogo variant="on-dark" />
          </Link>
        </header>
        <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-[#E5E7EB] bg-white p-7 text-center shadow-xs">
            <h1 className="text-lg font-semibold text-[#1F2933]">
              Khu vực dành cho Nhân viên / Quản trị viên
            </h1>
            <p className="mt-2 text-sm text-[#697586]">
              Vui lòng đăng nhập bằng tài khoản có quyền Staff, Manager hoặc Admin để truy cập.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                to="/login"
                className="inline-flex h-10 items-center rounded-lg bg-[#A65D42] px-4 text-sm font-medium text-white transition-colors hover:bg-[#8F4F37]"
              >
                Đăng nhập
              </Link>
              <Link
                to="/"
                className="inline-flex h-10 items-center rounded-lg border border-[#E5E7EB] bg-white px-4 text-sm font-medium text-[#1F2933] transition-colors hover:bg-[#F8F9FA]"
              >
                Về trang chủ
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-[#1F2933]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Charcoal Sidebar */}
      <aside
        aria-label="Điều hướng vận hành"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[220px] shrink-0 flex-col bg-[#20252B] text-white transition-transform duration-200 lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <Link
            to="/"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A65D42]"
          >
            <BrandLogo variant="on-dark" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng thanh bên"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {visibleGroups.map((group) => (
            <div key={group.groupLabel}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-white/45">
                {group.groupLabel}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-10 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A65D42]',
                        active
                          ? 'bg-[#343B43] font-semibold text-white'
                          : 'font-medium text-white/75 hover:bg-white/5 hover:text-white',
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          active ? 'text-[#A65D42]' : 'text-white/60',
                        )}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0 text-white/60" aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Context Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở thanh bên"
              aria-expanded={sidebarOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#1F2933] hover:bg-[#F8F9FA] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-[#697586] sm:inline">Quản trị</span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-[#697586] sm:inline" aria-hidden="true" />
              <span className="hidden text-xs font-medium text-[#697586] md:inline">
                {activeMeta.group}
              </span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-[#697586] md:inline" aria-hidden="true" />
              <span className="truncate font-semibold text-[#1F2933]">{activeMeta.title}</span>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="inline-flex items-center rounded-md border border-[#E5E7EB] bg-[#F8F9FA] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#697586]">
              {role}
            </span>
            {user && (
              <span className="hidden text-sm font-medium text-[#1F2933] sm:inline">
                {user.fullName}
              </span>
            )}
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
