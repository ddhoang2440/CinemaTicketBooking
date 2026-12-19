import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { CheckinPage } from '@/features/checkins/CheckinPage';
import { ReportsDashboardPage } from '@/features/reports/ReportsDashboardPage';
import { StaffManagementPage } from '@/features/reports/StaffManagementPage';
import { AuthContext, type AuthUser } from '@/lib/auth/useAuth';

function renderWithAuth(user: AuthUser | null, ui: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/admin/checkins']}>
      <AuthContext.Provider
        value={{
          user,
          isAuthenticated: Boolean(user),
          setSessionUser: () => {},
          logout: () => {},
        }}
      >
        {ui}
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe('OP-03 — Staff & Manager Role Scoping & UI Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('AdminLayout hides Manager-only links from Staff role', () => {
    renderWithAuth(
      {
        id: 'staff-1',
        fullName: 'Nhân viên A',
        email: 'staff@cinema.vn',
        role: 'staff',
        cinemaId: 'cin-1',
      },
      <AdminLayout />,
    );

    expect(screen.getByText('Soát vé QR')).toBeInTheDocument();
    expect(screen.queryByText('Báo cáo doanh thu')).not.toBeInTheDocument();
    expect(screen.queryByText('Nhân viên rạp')).not.toBeInTheDocument();
  });

  it('AdminLayout shows Manager links (Reports & Staff Management) to Manager role', () => {
    renderWithAuth(
      {
        id: 'mgr-1',
        fullName: 'Quản lý A',
        email: 'manager@cinema.vn',
        role: 'manager',
        cinemaId: 'cin-1',
      },
      <AdminLayout />,
    );

    expect(screen.getByText('Soát vé QR')).toBeInTheDocument();
    expect(screen.getByText('Báo cáo doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Nhân viên rạp')).toBeInTheDocument();
  });

  it('ReportsDashboardPage blocks Staff with explicit permission message', () => {
    renderWithAuth(
      {
        id: 'staff-1',
        fullName: 'Nhân viên A',
        email: 'staff@cinema.vn',
        role: 'staff',
        cinemaId: 'cin-1',
      },
      <ReportsDashboardPage />,
    );

    expect(screen.getByText('Không có quyền truy cập báo cáo')).toBeInTheDocument();
  });

  it('CheckinPage verifies and confirms QR check-in with explicit result banner', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/cinemas')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'cin-1', name: 'CINEMAHUB Q1' }], meta: { requestId: 'r1' } }),
          { status: 200 },
        );
      }
      if (url.includes('/showtimes') && !url.includes('/attendees')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'sh-1',
                cinemaId: 'cin-1',
                movieTitle: 'Mai',
                auditoriumName: 'Phòng 1',
                startsAt: '2026-12-20T12:30:00.000Z',
                state: 'on_sale',
              },
            ],
            meta: { requestId: 'r2' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/attendees')) {
        return new Response(
          JSON.stringify({
            data: {
              showtime: {
                id: 'sh-1',
                cinema_id: 'cin-1',
                cinema_name: 'CINEMAHUB Q1',
                auditorium_name: 'Phòng 1',
                movie_title: 'Mai',
                starts_at: '2026-12-20T12:30:00.000Z',
                state: 'on_sale',
              },
              attendees: [],
            },
            meta: { requestId: 'r3' },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/checkins')) {
        return new Response(
          JSON.stringify({
            data: {
              ticketId: 'tck-1',
              checkedInAt: '2026-12-20T12:15:00.000Z',
              bookingCode: 'BK-001',
              customerName: 'Trần Văn B',
              seatLabel: 'E4',
              movieTitle: 'Mai',
            },
            meta: { requestId: 'r4' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: {}, meta: { requestId: 'r0' } }), { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(
      {
        id: 'staff-1',
        fullName: 'Nhân viên A',
        email: 'staff@cinema.vn',
        role: 'staff',
        cinemaId: 'cin-1',
      },
      <CheckinPage />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue(/Mai/)).toBeInTheDocument();
    });

    const qrInput = screen.getByPlaceholderText('Quét hoặc dán mã QR từ vé của khách...');
    fireEvent.change(qrInput, { target: { value: 'valid-qr-code-123456' } });

    const submitBtn = screen.getByRole('button', { name: 'Xác nhận Check-in' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Check-in thành công!')).toBeInTheDocument();
      expect(screen.getByText('Trần Văn B')).toBeInTheDocument();
      expect(screen.getByText('E4')).toBeInTheDocument();
    });
  });

  it('ReportsDashboardPage renders KPIs, movie revenue chart, and occupancy table for Manager', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/cinemas')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'cin-1', name: 'CINEMAHUB Q1' }], meta: { requestId: 'r1' } }),
          { status: 200 },
        );
      }
      if (url.includes('/reports/revenue')) {
        return new Response(
          JSON.stringify({
            data: {
              cinemaId: 'cin-1',
              from: '2026-12-01',
              to: '2026-12-31',
              revenueVnd: 450000,
              currency: 'VND',
              byMovie: [
                { movieId: 'mov-1', movieTitle: 'Đào, Phở và Piano', ticketsSold: 5, revenueVnd: 450000 },
              ],
            },
            meta: { requestId: 'r2' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/reports/occupancy')) {
        return new Response(
          JSON.stringify({
            data: {
              cinemaId: 'cin-1',
              from: '2026-12-01',
              to: '2026-12-31',
              totalTickets: 5,
              totalVnd: 450000,
              occupancyRate: 0.1,
              totalCapacity: 50,
              byMovie: [],
              byShowtime: [
                {
                  showtimeId: 'sh-1',
                  movieTitle: 'Đào, Phở và Piano',
                  auditoriumName: 'Phòng 1',
                  startsAt: '2026-12-20T12:30:00.000Z',
                  ticketsSold: 5,
                  capacity: 50,
                  occupancyRate: 0.1,
                  revenueVnd: 450000,
                },
              ],
            },
            meta: { requestId: 'r3' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: {}, meta: { requestId: 'r0' } }), { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(
      {
        id: 'mgr-1',
        fullName: 'Quản lý A',
        email: 'manager@cinema.vn',
        role: 'manager',
        cinemaId: 'cin-1',
      },
      <ReportsDashboardPage />,
    );

    await waitFor(() => {
      expect(screen.getByText('5 vé')).toBeInTheDocument();
      expect(screen.getAllByText('10.0%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('50 ghế')).toBeInTheDocument();
      expect(screen.getAllByText('Đào, Phở và Piano').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('StaffManagementPage loads staff directory, filters, opens detail drawer, and toggles status', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/users/staff') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'st-1',
                email: 'staff1@cinema.vn',
                fullName: 'Nguyễn Nhân Viên',
                phone: '0901234567',
                status: 'active',
                role: 'staff',
                cinemaId: 'cin-1',
                cinemaName: 'Cinema Sài Gòn Center',
                createdAt: '2026-12-01T10:00:00.000Z',
              },
              {
                id: 'mgr-1',
                email: 'manager@cinema.vn',
                fullName: 'Quản lý A',
                phone: null,
                status: 'active',
                role: 'manager',
                cinemaId: 'cin-1',
                cinemaName: 'Cinema Sài Gòn Center',
                createdAt: '2026-12-01T09:00:00.000Z',
              },
            ],
            meta: { requestId: 'r1' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/users/staff/st-1/status') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({ data: { id: 'st-1', status: 'disabled' }, meta: { requestId: 'r2' } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: {}, meta: { requestId: 'r0' } }), { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(
      {
        id: 'mgr-1',
        fullName: 'Quản lý A',
        email: 'manager@cinema.vn',
        role: 'manager',
        cinemaId: 'cin-1',
      },
      <StaffManagementPage />,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Nguyễn Nhân Viên').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Quản lý A').length).toBeGreaterThanOrEqual(1);
    });

    // Search filters out Manager
    fireEvent.change(screen.getByLabelText('Tìm nhân viên'), {
      target: { value: 'Nguyễn Nhân Viên' },
    });
    expect(screen.queryByText('Quản lý A')).not.toBeInTheDocument();

    // Open detail drawer
    const [detailBtn] = screen.getAllByRole('button', { name: 'Xem chi tiết Nguyễn Nhân Viên' });
    fireEvent.click(detailBtn!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const [closeBtn] = screen.getAllByRole('button', { name: 'Đóng' });
    fireEvent.click(closeBtn!);

    // Toggle status via confirm dialog
    const [disableBtn] = screen.getAllByRole('button', { name: 'Vô hiệu hóa' });
    fireEvent.click(disableBtn!);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));

    await waitFor(() => {
      expect(screen.getByText(/Đã vô hiệu hóa tài khoản Nguyễn Nhân Viên/i)).toBeInTheDocument();
    });
  });

  it('StaffManagementPage blocks unauthorized staff/customer roles', () => {
    renderWithAuth(
      {
        id: 'cust-1',
        fullName: 'Khách hàng',
        email: 'cust@cinema.vn',
        role: 'customer',
      },
      <StaffManagementPage />,
    );
    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument();
  });
});
