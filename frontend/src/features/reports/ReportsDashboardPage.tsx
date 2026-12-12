import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BarChart3, CalendarDays, Film, ShieldAlert, Ticket, Users } from 'lucide-react';
import { formatVietnamDateTime, formatVnd } from '@/lib/utils/format';
import { fetchCinemas, type CinemaOption } from '@/features/checkins/checkins.api';
import { NotificationStatusPanel } from '@/features/notifications/NotificationStatusPanel';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import {
  fetchOccupancyReport,
  fetchRevenueReport,
  type ReportSummaryResponse,
  type RevenueReportResponse,
} from './reports.api';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function ReportsDashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isManagerOrAdmin = user?.role === 'manager' || user?.role === 'admin';
  const assignedCinemaId = user?.cinemaId ?? '';

  const [cinemas, setCinemas] = useState<CinemaOption[]>([]);
  const [cinemaId, setCinemaId] = useState<string>(assignedCinemaId);
  const [from, setFrom] = useState<string>(() => daysAgoIso(30));
  const [to, setTo] = useState<string>(() => todayIso());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revenue, setRevenue] = useState<RevenueReportResponse | null>(null);
  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);

  useEffect(() => {
    if (!isAdmin && assignedCinemaId) {
      setCinemaId(assignedCinemaId);
    }
  }, [isAdmin, assignedCinemaId]);

  useEffect(() => {
    let active = true;
    fetchCinemas()
      .then((list) => {
        if (!active) return;
        setCinemas(list);
        if (isAdmin && !cinemaId && list.length > 0) {
          setCinemaId(list[0]!.id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, cinemaId]);

  const loadReports = useCallback(async () => {
    if (!cinemaId || !isManagerOrAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [rev, occ] = await Promise.all([
        fetchRevenueReport({ cinemaId, from, to }),
        fetchOccupancyReport({ cinemaId, from, to }),
      ]);
      setRevenue(rev);
      setSummary(occ);
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể tải dữ liệu báo cáo.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [cinemaId, from, to, isManagerOrAdmin]);

  useEffect(() => {
    if (cinemaId && isManagerOrAdmin) {
      void loadReports();
    }
  }, [cinemaId, isManagerOrAdmin, loadReports]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadReports();
  };

  const maxMovieRevenue = useMemo(() => {
    const items = revenue?.byMovie ?? [];
    return Math.max(1, ...items.map((m) => m.revenueVnd));
  }, [revenue]);

  if (!isManagerOrAdmin) {
    return (
      <div className="rounded-xl border border-red-700/30 bg-red-50 p-6 text-red-950">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-bold">Không có quyền truy cập báo cáo</h1>
            <p className="mt-1 text-sm">
              Báo cáo doanh thu và tỉ lệ lấp đầy chỉ dành cho tài khoản Quản lý rạp (Manager) hoặc
              Quản trị viên (Admin).
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#261305]">Báo cáo Doanh thu & Tỉ lệ lấp đầy</h1>
          <p className="mt-1 text-sm text-[#5C4433]">
            Thống kê doanh thu VNĐ, lượng vé bán và công suất phòng chiếu theo cụm rạp.
          </p>
        </div>
        <NotificationStatusPanel />
      </div>

      {/* Bộ lọc báo cáo */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#E5D2BC] bg-[#F2DFCA]/35 p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="report-cinema" className="block text-sm font-semibold text-[#261305]">
              Cụm rạp
            </label>
            <select
              id="report-cinema"
              value={cinemaId}
              disabled={!isAdmin}
              onChange={(e) => setCinemaId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] disabled:bg-[#F2DFCA]/50"
            >
              {cinemas.length === 0 && (
                <option value={cinemaId}>
                  {cinemaId ? `Rạp (${cinemaId.slice(0, 8)}...)` : 'Đang tải rạp...'}
                </option>
              )}
              {cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-from" className="block text-sm font-semibold text-[#261305]">
              Từ ngày
            </label>
            <input
              id="report-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
            />
          </div>

          <div>
            <label htmlFor="report-to" className="block text-sm font-semibold text-[#261305]">
              Đến ngày
            </label>
            <input
              id="report-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading || !cinemaId}
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600] disabled:opacity-50"
            >
              {loading ? 'Đang tải...' : 'Xem báo cáo'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-red-700/30 bg-red-50 p-4 text-sm text-red-950">
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5D2BC] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#5C4433]">
            <span>Tổng doanh thu</span>
            <BarChart3 className="h-4 w-4 text-[#B85200]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#261305]">
            {formatVnd(revenue?.revenueVnd ?? summary?.totalVnd ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5D2BC] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#5C4433]">
            <span>Tổng vé đã bán</span>
            <Ticket className="h-4 w-4 text-[#B85200]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#261305]">
            {(summary?.totalTickets ?? 0).toLocaleString('vi-VN')} vé
          </p>
        </div>

        <div className="rounded-xl border border-[#E5D2BC] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#5C4433]">
            <span>Tỉ lệ lấp đầy</span>
            <Users className="h-4 w-4 text-[#B85200]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#261305]">
            {((summary?.occupancyRate ?? 0) * 100).toFixed(1)}%
          </p>
        </div>

        <div className="rounded-xl border border-[#E5D2BC] bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#5C4433]">
            <span>Tổng sức chứa</span>
            <CalendarDays className="h-4 w-4 text-[#B85200]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#261305]">
            {(summary?.totalCapacity ?? 0).toLocaleString('vi-VN')} ghế
          </p>
        </div>
      </div>

      {/* Biểu đồ doanh thu theo phim */}
      <section className="rounded-xl border border-[#E5D2BC] bg-white p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Film className="h-5 w-5 text-[#B85200]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#261305]">Biểu đồ doanh thu theo phim</h2>
        </div>

        <div className="mt-4 space-y-3">
          {(revenue?.byMovie ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-[#5C4433]">
              Chưa có dữ liệu doanh thu trong khoảng thời gian đã chọn.
            </p>
          ) : (
            revenue!.byMovie.map((item) => {
              const pct = Math.max(4, Math.round((item.revenueVnd / maxMovieRevenue) * 100));
              return (
                <div key={item.movieId} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-[#261305]">{item.movieTitle}</span>
                    <span className="text-xs font-medium text-[#5C4433]">
                      {item.ticketsSold} vé ·{' '}
                      <strong className="text-[#261305]">{formatVnd(item.revenueVnd)}</strong>
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded bg-[#F2DFCA]">
                    <div
                      className="h-full rounded bg-[#B85200]"
                      style={{ width: `${pct}%` }}
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Doanh thu ${item.movieTitle}`}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Bảng chi tiết tỉ lệ lấp đầy theo suất chiếu */}
      <section className="rounded-xl border border-[#E5D2BC] bg-white p-4 sm:p-6">
        <h2 className="text-lg font-bold text-[#261305]">Chi tiết suất chiếu & Tỉ lệ lấp đầy</h2>
        <div className="mt-4 overflow-x-auto">
          {(summary?.byShowtime ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-[#5C4433]">
              Không có suất chiếu nào trong khoảng thời gian đã chọn.
            </p>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5D2BC] text-xs font-semibold uppercase text-[#5C4433]">
                  <th className="py-2.5 pr-4">Phim</th>
                  <th className="py-2.5 pr-4">Phòng</th>
                  <th className="py-2.5 pr-4">Giờ chiếu</th>
                  <th className="py-2.5 pr-4">Vé / Sức chứa</th>
                  <th className="py-2.5 pr-4">Lấp đầy</th>
                  <th className="py-2.5 text-right">Doanh thu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5D2BC]/60">
                {summary!.byShowtime.map((s) => (
                  <tr key={s.showtimeId} className="hover:bg-[#FFF9F3]">
                    <td className="py-3 pr-4 font-semibold text-[#261305]">{s.movieTitle}</td>
                    <td className="py-3 pr-4 text-[#5C4433]">{s.auditoriumName}</td>
                    <td className="py-3 pr-4 text-xs text-[#5C4433]">
                      {formatVietnamDateTime(s.startsAt)}
                    </td>
                    <td className="py-3 pr-4 font-medium text-[#261305]">
                      {s.ticketsSold} / {s.capacity}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="inline-flex rounded bg-[#F2DFCA] px-2 py-0.5 text-xs font-semibold text-[#261305]">
                        {(s.occupancyRate * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-3 text-right font-semibold text-[#261305]">
                      {formatVnd(s.revenueVnd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
