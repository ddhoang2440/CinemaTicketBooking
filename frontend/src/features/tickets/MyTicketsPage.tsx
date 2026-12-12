import { useQuery } from '@tanstack/react-query';
import { Film, Search } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '@/lib/api/client';
import { fetchMyBookings, type BookingSummary } from '@/features/bookings/api';
import { errorMessage, formatShowtime, formatVnd } from '@/features/bookings/format';
import { inputClass, primaryButton, secondaryButton } from '@/features/bookings/styles';
import { Notice, Skeleton } from '@/features/bookings/ui';
import { cn } from '@/lib/utils/cn';

/**
 * My Tickets: the signed-in member's bookings grouped into upcoming / history / cancelled.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

type TabKey = 'upcoming' | 'history' | 'cancelled';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'upcoming', label: 'Sắp diễn ra' },
  { key: 'history', label: 'Lịch sử' },
  { key: 'cancelled', label: 'Đã hủy' },
];

const CANCELLED_STATUSES = ['cancelled', 'cancellation_pending', 'payment_failed', 'expired'];

/** Unpaid (pending_payment) bookings stay visible next to confirmed ones, labelled "Chờ thanh toán". */
function tabOf(booking: BookingSummary, now: number): TabKey {
  if (CANCELLED_STATUSES.includes(booking.status)) return 'cancelled';
  return new Date(booking.showtime.startsAt).getTime() > now ? 'upcoming' : 'history';
}

function statusLabel(booking: BookingSummary, now: number): string {
  switch (booking.status) {
    case 'cancelled':
      return 'Đã hủy';
    case 'cancellation_pending':
      return 'Đang xử lý hủy';
    case 'payment_failed':
      return 'Thanh toán thất bại';
    case 'expired':
      return 'Đã hết hạn giữ ghế';
    case 'pending_payment':
      return 'Chờ thanh toán';
    default:
      if (booking.ticketStatuses.length > 0 && booking.ticketStatuses.every((s) => s === 'used')) {
        return 'Đã check-in';
      }
      if (booking.ticketCount === 0) return 'Đang phát hành vé';
      return new Date(booking.showtime.startsAt).getTime() > now
        ? 'Sắp diễn ra'
        : 'Đã qua suất chiếu';
  }
}

function BookingCard({ booking, now }: { booking: BookingSummary; now: number }) {
  const seats = booking.seats.map((s) => s.label).join(', ');
  return (
    <li className="flex flex-col gap-4 rounded-xl border border-[#DEC0B1] bg-white p-5 md:flex-row">
      <div className="flex h-[132px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F2DFCA]">
        {booking.movie.posterUrl ? (
          <img src={booking.movie.posterUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <Film className="h-8 w-8 text-[#261305]/50" aria-hidden="true" />
        )}
      </div>
      <div className="flex-1 space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{booking.movie.title}</h2>
          <span className="rounded-full border border-[#DEC0B1] px-2 py-0.5 text-xs">
            {booking.showtime.format}
          </span>
          <span className="rounded-full bg-[#F4B057]/30 px-2 py-0.5 text-xs font-semibold">
            {statusLabel(booking, now)}
          </span>
        </div>
        <p>
          {booking.cinema.name} — {booking.auditorium.name}
        </p>
        <p className="tabular-nums">{formatShowtime(booking.showtime.startsAt)}</p>
        <p>
          Mã đặt vé: <span className="font-semibold break-all">{booking.bookingCode}</span>
        </p>
        <p>
          Ghế: {seats} ({booking.seats.length} vé)
        </p>
      </div>
      <div className="flex flex-col items-start justify-between gap-3 md:items-end">
        <p className="text-lg font-bold tabular-nums">{formatVnd(booking.totalVnd)}</p>
        <Link className={primaryButton} to={`/my-tickets/${booking.id}`}>
          Xem chi tiết vé
        </Link>
      </div>
    </li>
  );
}

export function MyTicketsPage() {
  const [tab, setTab] = useState<TabKey>('upcoming');
  const [search, setSearch] = useState('');
  const query = useQuery({ queryKey: ['my-bookings'], queryFn: fetchMyBookings, staleTime: 0 });

  const now = Date.now();
  const grouped = useMemo(() => {
    const groups: Record<TabKey, BookingSummary[]> = { upcoming: [], history: [], cancelled: [] };
    for (const booking of query.data ?? []) {
      groups[tabOf(booking, Date.now())].push(booking);
    }
    return groups;
  }, [query.data]);

  const needle = search.trim().toLowerCase();
  const visible = grouped[tab].filter(
    (b) =>
      needle === '' ||
      b.movie.title.toLowerCase().includes(needle) ||
      b.bookingCode.toLowerCase().includes(needle),
  );

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!offset) return;
    event.preventDefault();
    const next = TABS[(index + offset + TABS.length) % TABS.length];
    if (next) {
      setTab(next.key);
      document.getElementById(`tab-${next.key}`)?.focus();
    }
  };

  let content;
  if (query.isPending) {
    content = <Skeleton label="Đang tải vé của bạn" />;
  } else if (query.isError) {
    const unauthorized = query.error instanceof ApiClientError && query.error.status === 401;
    content = unauthorized ? (
      <Notice tone="error" title="Phiên đăng nhập đã hết hạn">
        <Link className="underline" to="/login" state={{ returnTo: '/my-tickets' }}>
          Đăng nhập lại
        </Link>{' '}
        để xem vé của bạn.
      </Notice>
    ) : (
      <div className="space-y-3">
        <Notice tone="error" title="Không thể tải danh sách vé">
          {errorMessage(query.error)}
        </Notice>
        <button type="button" className={secondaryButton} onClick={() => void query.refetch()}>
          Thử lại
        </button>
      </div>
    );
  } else if (visible.length === 0) {
    content = (
      <div className="rounded-xl border border-[#DEC0B1] bg-white p-10 text-center">
        <p className="mb-4 font-semibold">
          {needle ? 'Không tìm thấy vé phù hợp.' : 'Chưa có vé nào trong mục này.'}
        </p>
        {needle ? (
          <button type="button" className={secondaryButton} onClick={() => setSearch('')}>
            Đặt lại
          </button>
        ) : (
          <Link className={primaryButton} to="/movies">
            Khám phá phim
          </Link>
        )}
      </div>
    );
  } else {
    content = (
      <ul className="space-y-4">
        {visible.map((b) => (
          <BookingCard key={b.id} booking={b} now={now} />
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-10 sm:px-6">
      <h1 className="text-[32px] font-bold leading-10">Vé của tôi</h1>
      <p className="mb-6 text-sm text-[#261305]/75">Xem và quản lý các vé xem phim bạn đã đặt.</p>

      <div
        role="tablist"
        aria-label="Nhóm vé"
        className="mb-4 flex gap-6 border-b border-[#DEC0B1]"
      >
        {TABS.map((t, index) => (
          <button
            key={t.key}
            id={`tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls="tickets-panel"
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            onKeyDown={(e) => onTabKey(e, index)}
            className={cn(
              'h-11 border-b-2 px-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#261305]',
              tab === t.key
                ? 'border-[#D56301] text-[#261305]'
                : 'border-transparent text-[#261305]/65',
            )}
          >
            {t.label} ({grouped[t.key].length})
          </button>
        ))}
      </div>

      <div className="relative mb-6">
        <label htmlFor="ticket-search" className="sr-only">
          Tìm theo tên phim hoặc mã đặt vé
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#261305]/50"
          aria-hidden="true"
        />
        <input
          id="ticket-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên phim hoặc mã đặt vé"
          className={cn(inputClass, 'pl-9')}
        />
      </div>

      <div id="tickets-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {content}
      </div>
    </div>
  );
}
