import { Clock3, Loader2, Trash2 } from 'lucide-react';
import type { SeatHoldDto, SeatStateDto } from '@/features/seats/types';
import { formatCountdownMmSs, getSeatLabel } from '@/features/seats/utils/seatSelection';
import type { SeatQuoteDto, ShowtimeDto } from '@/features/showtimes/types';
import {
  formatShowtimeDate,
  formatShowtimeTime,
  formatSubtitleLabel,
  formatVnd,
} from '@/features/showtimes/utils/formatters';
import { cn } from '@/lib/utils/cn';

export interface BookingSummaryPanelProps {
  showtime: ShowtimeDto;
  seats: SeatStateDto[];
  selectedSeatIds: string[];
  quote: SeatQuoteDto | null;
  quoteLoading: boolean;
  quoteError: string | null;
  activeHold: SeatHoldDto | null;
  remainingSeconds: number;
  holdSubmitting: boolean;
  releasingHold: boolean;
  isAuthenticated: boolean;
  onCreateHoldOrLogin: () => void;
  onReleaseHold: () => void;
  onProceedToCheckout: () => void;
}

const SEAT_TYPE_LABELS: Record<string, string> = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Ghế đôi',
};

export function BookingSummaryPanel({
  showtime,
  seats,
  selectedSeatIds,
  quote,
  quoteLoading,
  quoteError,
  activeHold,
  remainingSeconds,
  holdSubmitting,
  releasingHold,
  isAuthenticated,
  onCreateHoldOrLogin,
  onReleaseHold,
  onProceedToCheckout,
}: BookingSummaryPanelProps) {
  const seatMap = new Map(seats.map((s) => [s.id, s]));
  const selectedSeats = selectedSeatIds
    .map((id) => seatMap.get(id))
    .filter((s): s is SeatStateDto => Boolean(s));

  const subtitleLabel = formatSubtitleLabel(showtime.subtitleType);

  const groupedQuote = (() => {
    if (!quote) return [];
    const groups = new Map<string, { seatType: string; count: number; subtotalVnd: number }>();
    for (const item of quote.items) {
      const existing = groups.get(item.seatType);
      if (existing) {
        existing.count += 1;
        existing.subtotalVnd += item.unitPriceVnd;
      } else {
        groups.set(item.seatType, {
          seatType: item.seatType,
          count: 1,
          subtotalVnd: item.unitPriceVnd,
        });
      }
    }
    return Array.from(groups.values());
  })();

  const displayTotalVnd = activeHold ? activeHold.totalVnd : quote?.totalVnd ?? 0;
  const canCreateHold =
    selectedSeats.length >= 1 &&
    selectedSeats.length <= 8 &&
    !quoteLoading &&
    !quoteError &&
    !holdSubmitting &&
    showtime.state === 'on_sale';

  return (
    <aside
      aria-label="Tóm tắt đặt vé"
      className="rounded-xl border border-[#D7C4B0] bg-white p-5 text-[#261305] lg:sticky lg:top-[88px]"
    >
      <h2 className="border-b border-[#E5D2BC] pb-3 text-lg font-bold">Tóm tắt đặt vé</h2>

      <div className="mt-4 space-y-1.5 text-sm">
        <p className="font-bold text-[#261305]">{showtime.movieTitle ?? 'Phim đã chọn'}</p>
        <p className="text-[#5C4433]">{showtime.cinemaName ?? 'Rạp CINEMAHUB'}</p>
        <p className="text-xs text-[#5C4433]">
          {formatShowtimeDate(showtime.startsAt)} • {formatShowtimeTime(showtime.startsAt)} •{' '}
          {showtime.format}
          {subtitleLabel ? ` (${subtitleLabel})` : ''}
          {showtime.auditoriumName ? ` • ${showtime.auditoriumName}` : ''}
        </p>
      </div>

      {/* Active Hold Banner (ONLY after backend confirms hold!) */}
      {activeHold && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-lg border border-[#D56301] bg-[#FFF2E2] p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase text-[#9A4600]">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              <span>Đang giữ ghế</span>
            </span>
            <span
              data-testid="hold-countdown"
              className="font-mono text-base font-bold text-[#261305]"
            >
              {formatCountdownMmSs(remainingSeconds)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#5C4433]">
            Mã giữ ghế đã được máy chủ xác nhận. Vui lòng hoàn tất thanh toán trước khi hết giờ.
          </p>
        </div>
      )}

      {/* Selected Seats */}
      <div className="mt-4 border-t border-[#E5D2BC] pt-4">
        <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#5C4433]">
          <span>Ghế đã chọn</span>
          <span>{selectedSeats.length} / 8 ghế</span>
        </div>
        {selectedSeats.length === 0 ? (
          <p className="mt-2 text-sm text-[#5C4433]">Chưa chọn ghế</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selectedSeats.map((s) => (
              <span
                key={s.id}
                className="rounded border border-[#D7C4B0] bg-[#FFF9F3] px-2 py-0.5 text-xs font-semibold text-[#261305]"
              >
                {getSeatLabel(s)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Authoritative Backend Price Breakdown */}
      <div className="mt-4 border-t border-[#E5D2BC] pt-4">
        <h3 className="text-xs font-semibold uppercase text-[#5C4433]">Chi tiết giá vé</h3>

        {selectedSeats.length === 0 ? (
          <p className="mt-2 text-xs text-[#5C4433]">Chọn ghế để xem báo giá từ hệ thống.</p>
        ) : quoteLoading ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-[#5C4433]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Đang tính giá từ máy chủ...</span>
          </p>
        ) : quoteError ? (
          <p role="alert" className="mt-2 text-xs font-medium text-red-700">
            {quoteError}
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {groupedQuote.map((row) => (
              <li key={row.seatType} className="flex items-center justify-between">
                <span className="text-[#5C4433]">
                  Ghế {SEAT_TYPE_LABELS[row.seatType] ?? row.seatType} × {row.count}
                </span>
                <span className="font-medium tabular-nums">{formatVnd(row.subtotalVnd)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-[#E5D2BC] pt-3">
          <span className="text-sm font-semibold">Tổng tiền vé</span>
          <span data-testid="summary-total-vnd" className="text-xl font-bold text-[#9A4600]">
            {formatVnd(displayTotalVnd)}
          </span>
        </div>
      </div>

      {/* Hold Policy Note */}
      {!activeHold && (
        <p className="mt-3 text-xs text-[#5C4433]">
          Thời gian giữ ghế 5 phút chỉ bắt đầu sau khi bạn nhấn xác nhận giữ ghế và hệ thống phản
          hồi thành công.
        </p>
      )}

      {/* Actions */}
      <div className="mt-5 space-y-2.5">
        {activeHold ? (
          <>
            <button
              type="button"
              onClick={onProceedToCheckout}
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] transition-colors hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#261305]"
            >
              Tiếp tục thanh toán
            </button>
            <button
              type="button"
              disabled={releasingHold}
              onClick={onReleaseHold}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[#261305]/30 px-4 text-xs font-semibold text-[#261305] transition-colors hover:bg-[#F2DFCA] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{releasingHold ? 'Đang giải phóng...' : 'Giải phóng ghế & chọn lại'}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={!canCreateHold}
            aria-disabled={!canCreateHold}
            onClick={onCreateHoldOrLogin}
            className={cn(
              'inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#261305]',
              canCreateHold
                ? 'bg-[#B85200] text-[#FFF9F3] hover:bg-[#9A4600]'
                : 'cursor-not-allowed bg-[#E5D2BC] text-[#5C4433]',
            )}
          >
            {holdSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>
              {holdSubmitting
                ? 'Đang giữ ghế...'
                : isAuthenticated
                  ? 'Giữ ghế & Tiếp tục'
                  : 'Đăng nhập để giữ ghế'}
            </span>
          </button>
        )}
      </div>
    </aside>
  );
}

