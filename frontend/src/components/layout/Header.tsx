import { ChevronDown, LogOut, Menu, Search, ShieldCheck, Ticket, UserRound, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { useAuth, type AuthUser } from '@/lib/auth/useAuth';
import { cn } from '@/lib/utils/cn';

const NAV_ITEMS = [
  { label: 'Phim', to: '/movies' },
  { label: 'Rạp chiếu', to: '/cinemas' },
  { label: 'Lịch chiếu', to: '/showtimes' },
] as const;

export interface HeaderProps {
  /** Optional override primarily for isolated tests; defaults to AuthContext. */
  user?: AuthUser | null;
  onLogout?: () => void;
  onSearch?: (query: string) => void;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TV';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function Header({ user: userProp, onLogout, onSearch }: HeaderProps) {
  const auth = useAuth();
  const user = userProp !== undefined ? userProp : auth.user;
  const handleLogout = onLogout ?? auth.logout;

  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);

  const isPathActive = (target: string) =>
    location.pathname === target || location.pathname.startsWith(`${target}/`);

  useEffect(() => {
    setMobileOpen(false);
    setMobileSearchOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (accountOpen) {
          setAccountOpen(false);
          accountBtnRef.current?.focus();
        }
        if (mobileOpen) {
          setMobileOpen(false);
          mobileMenuBtnRef.current?.focus();
        }
        setMobileSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [accountOpen, mobileOpen]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (onSearch) {
      onSearch(trimmed);
      return;
    }
    navigate(trimmed ? `/movies?q=${encodeURIComponent(trimmed)}` : '/movies');
  };

  const isAdminOrStaff = user && (user.role === 'staff' || user.role === 'manager' || user.role === 'admin');

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
      <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left cluster: BrandLogo + Desktop Nav */}
        <div className="flex min-w-0 items-center gap-6 lg:gap-8">
          <Link
            to="/"
            aria-label="CINEMAHUB Trang chủ"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] focus-visible:ring-offset-2 focus-visible:ring-offset-[#261305]"
          >
            <BrandLogo variant="on-dark" />
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden h-[72px] items-center gap-5 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = isPathActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-full items-center whitespace-nowrap border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]',
                    active
                      ? 'border-[#F4B057] font-semibold text-[#FFF9F3]'
                      : 'border-transparent font-medium text-[#FFF9F3]/85 hover:text-[#F4B057]',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right cluster: Search + Auth / Account + Mobile Triggers */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3 lg:gap-4">
          {/* Desktop Search */}
          <form
            role="search"
            aria-label="Tìm kiếm phim"
            onSubmit={submitSearch}
            className="hidden h-10 w-48 items-center rounded-lg bg-[#FFF9F3] px-3 text-[#261305] focus-within:ring-2 focus-within:ring-[#F4B057] lg:flex lg:w-52"
          >
            <Search className="mr-2 h-4 w-4 shrink-0 text-[#5C4433]" aria-hidden="true" />
            <input
              id="header-movie-search"
              name="q"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên phim..."
              aria-label="Tìm tên phim"
              className="w-full bg-transparent text-sm text-[#261305] placeholder:text-[#5C4433] focus:outline-none"
            />
          </form>

          {/* Tablet/Mobile Search Toggle */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={mobileSearchOpen ? 'Đóng tìm kiếm' : 'Mở tìm kiếm'}
            aria-expanded={mobileSearchOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#4A2B13] text-[#FFF9F3] transition-colors hover:border-[#F4B057] hover:text-[#F4B057] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] sm:h-10 sm:w-10 lg:hidden"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          {user ? (
            <>
              <Link
                to="/my-tickets"
                aria-current={isPathActive('/my-tickets') ? 'page' : undefined}
                className={cn(
                  'hidden h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] lg:inline-flex',
                  isPathActive('/my-tickets')
                    ? 'font-semibold text-[#F4B057]'
                    : 'font-medium text-[#FFF9F3] hover:text-[#F4B057]',
                )}
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Vé của tôi</span>
              </Link>

              <div className="relative" ref={accountMenuRef}>
                <button
                  ref={accountBtnRef}
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label="Menu tài khoản"
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#FFF9F3]/35 px-2.5 sm:px-3 text-sm font-medium text-[#FFF9F3] transition-colors hover:border-[#F4B057] hover:bg-[#371E0B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#B85200] text-xs font-bold text-[#FFF9F3]">
                    {getInitials(user.fullName)}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">{user.fullName}</span>
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    aria-label="Tùy chọn tài khoản"
                    className="absolute right-0 mt-2 w-56 rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] py-1.5 text-[#261305] shadow-lg"
                  >
                    <div className="border-b border-[#E5D2BC] px-3.5 py-2">
                      <p className="truncate text-sm font-semibold">{user.fullName}</p>
                      {user.email && <p className="truncate text-xs text-[#5C4433]">{user.email}</p>}
                    </div>
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="flex items-center gap-2 px-3.5 py-2 text-sm hover:bg-[#F2DFCA] focus-visible:bg-[#F2DFCA] focus-visible:outline-none"
                    >
                      <UserRound className="h-4 w-4" aria-hidden="true" />
                      <span>Hồ sơ cá nhân</span>
                    </Link>
                    <Link
                      to="/my-tickets"
                      role="menuitem"
                      className="flex items-center gap-2 px-3.5 py-2 text-sm hover:bg-[#F2DFCA] focus-visible:bg-[#F2DFCA] focus-visible:outline-none"
                    >
                      <Ticket className="h-4 w-4" aria-hidden="true" />
                      <span>Vé của tôi</span>
                    </Link>
                    {isAdminOrStaff && (
                      <Link
                        to="/admin"
                        role="menuitem"
                        className="flex items-center gap-2 px-3.5 py-2 text-sm hover:bg-[#F2DFCA] focus-visible:bg-[#F2DFCA] focus-visible:outline-none"
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Quản lý / Soát vé</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        handleLogout();
                      }}
                      className="flex w-full items-center gap-2 border-t border-[#E5D2BC] px-3.5 py-2 text-left text-sm font-medium text-[#9A4600] hover:bg-[#F2DFCA] focus-visible:bg-[#F2DFCA] focus-visible:outline-none"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link
                to="/register"
                className="hidden whitespace-nowrap px-2 text-sm font-medium text-[#FFF9F3]/85 transition-colors hover:text-[#F4B057] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] sm:inline-flex"
              >
                Đăng ký
              </Link>
              <Link
                to="/login"
                className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-[#FFF9F3]/40 px-2.5 text-xs font-semibold text-[#FFF9F3] transition-colors hover:bg-[#FFF9F3] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] sm:h-10 sm:min-w-[108px] sm:px-4 sm:text-sm"
              >
                Đăng nhập
              </Link>
            </>
          )}

          {/* Mobile Hamburger Button */}
          <button
            ref={mobileMenuBtnRef}
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#4A2B13] text-[#FFF9F3] transition-colors hover:border-[#F4B057] hover:text-[#F4B057] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] sm:h-10 sm:w-10 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Expandable Search Bar for Tablet/Mobile */}
      {mobileSearchOpen && (
        <div className="border-t border-[#4A2B13] bg-[#261305] px-4 py-3 lg:hidden">
          <form
            role="search"
            aria-label="Tìm kiếm phim trên di động"
            onSubmit={submitSearch}
            className="mx-auto flex h-10 max-w-[1280px] items-center rounded-lg bg-[#FFF9F3] px-3 text-[#261305]"
          >
            <Search className="mr-2 h-4 w-4 shrink-0 text-[#5C4433]" aria-hidden="true" />
            <input
              id="mobile-movie-search"
              name="q"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên phim..."
              aria-label="Tìm tên phim"
              className="w-full bg-transparent text-sm text-[#261305] placeholder:text-[#5C4433] focus:outline-none"
            />
          </form>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="border-t border-[#4A2B13] bg-[#261305] px-4 py-4 md:hidden"
        >
          <nav aria-label="Điều hướng di động" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isPathActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-11 items-center rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]',
                    active
                      ? 'bg-[#371E0B] font-semibold text-[#F4B057]'
                      : 'font-medium text-[#FFF9F3] hover:bg-[#371E0B]',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {user ? (
              <>
                <Link
                  to="/my-tickets"
                  className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[#FFF9F3] hover:bg-[#371E0B]"
                >
                  <Ticket className="h-4 w-4" aria-hidden="true" />
                  <span>Vé của tôi</span>
                </Link>
                <Link
                  to="/profile"
                  className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[#FFF9F3] hover:bg-[#371E0B]"
                >
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  <span>Hồ sơ cá nhân</span>
                </Link>
              </>
            ) : (
              <Link
                to="/register"
                className="flex h-11 items-center rounded-lg px-3 text-sm font-medium text-[#FFF9F3] hover:bg-[#371E0B]"
              >
                Đăng ký tài khoản
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

