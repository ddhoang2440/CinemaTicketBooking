import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { BookingLayout } from '@/components/layout/BookingLayout';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';

describe('CINEMAHUB Shared Layout & Brand Components', () => {
  it('renders canonical BrandLogo SVG without Material icon fallback', () => {
    const { container } = render(<BrandLogo />);
    expect(screen.getByText('CINEMAHUB')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('renders Header unauthenticated state, dynamic active nav, and mobile drawer keyboard Escape', () => {
    render(
      <MemoryRouter initialEntries={['/cinemas']}>
        <Header user={null} />
      </MemoryRouter>,
    );

    const cinemasLink = screen.getByRole('link', { name: 'Rạp chiếu' });
    const moviesLink = screen.getByRole('link', { name: 'Phim' });
    expect(cinemasLink).toHaveAttribute('aria-current', 'page');
    expect(moviesLink).not.toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Tra cứu vé' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toBeInTheDocument();

    const menuBtn = screen.getByRole('button', { name: /Mở menu điều hướng/i });
    fireEvent.click(menuBtn);
    expect(screen.getByRole('navigation', { name: 'Điều hướng di động' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Điều hướng di động' })).not.toBeInTheDocument();
  });

  it('renders Header authenticated state with avatar initials, dropdown menu, and logout callback', () => {
    const onLogout = vi.fn();
    render(
      <MemoryRouter initialEntries={['/my-tickets']}>
        <Header
          user={{
            id: 'u-1',
            fullName: 'Nguyễn Văn A',
            email: 'a@cinema.vn',
            role: 'customer',
          }}
          onLogout={onLogout}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('NA')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vé của tôi' })).toHaveAttribute('aria-current', 'page');

    const accountBtn = screen.getByRole('button', { name: 'Menu tài khoản' });
    fireEvent.click(accountBtn);
    expect(screen.getByRole('menu', { name: 'Tùy chọn tài khoản' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('renders Footer with copyright and without invented hotline/email', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );

    expect(screen.getByText('© 2026 CINEMAHUB')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Khám phá' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hỗ trợ' })).toBeInTheDocument();
    expect(screen.queryByText(/1900/)).not.toBeInTheDocument();
  });

  it('renders AuthLayout, BookingLayout with hold countdown, and role-scoped AdminLayout', () => {
    const { rerender } = render(
      <MemoryRouter>
        <AuthLayout>
          <div>Auth Form</div>
        </AuthLayout>
      </MemoryRouter>,
    );
    expect(screen.getByText('Auth Form')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CINEMAHUB Trang chủ' })).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <BookingLayout currentStep="checkout" holdCountdownText="04:30">
          <div>Checkout Body</div>
        </BookingLayout>
      </MemoryRouter>,
    );
    expect(screen.getByText('04:30')).toBeInTheDocument();
    expect(screen.getByText('2. Thanh toán')).toHaveAttribute('aria-current', 'step');

    rerender(
      <MemoryRouter initialEntries={['/admin/checkins']}>
        <AdminLayout
          user={{ id: 'c-1', fullName: 'Customer', email: 'c@cinema.vn', role: 'customer' }}
        >
          <div>Staff View</div>
        </AdminLayout>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { name: /Khu vực dành cho Nhân viên \/ Quản trị viên/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Soát vé QR' })).not.toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={['/admin/checkins']}>
        <AdminLayout
          user={{ id: 's-1', fullName: 'Staff Q1', email: 's@cinema.vn', role: 'staff' }}
        >
          <div>Staff View</div>
        </AdminLayout>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Soát vé QR' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Báo cáo doanh thu' })).not.toBeInTheDocument();
  });
});

