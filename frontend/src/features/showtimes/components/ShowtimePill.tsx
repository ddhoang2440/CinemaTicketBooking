import type { ShowtimeDto } from '@/features/showtimes/types';
import {
  formatShowtimeStateLabel,
  formatShowtimeTime,
  formatSubtitleLabel,
  formatVnd,
} from '@/features/showtimes/utils/formatters';
import { cn } from '@/lib/utils/cn';

export interface ShowtimePillProps {
  showtime: ShowtimeDto;
  selected: boolean;
  onSelect: (showtime: ShowtimeDto) => void;
}

export function ShowtimePill({ showtime, selected, onSelect }: ShowtimePillProps) {
  const isOpen = showtime.state === 'on_sale';
  const isSoldOut = Boolean(showtime.isSoldOut) || (isOpen && showtime.availableSeatsCount === 0);
  const isDisabled = !isOpen || isSoldOut;

  const subtitleLabel = formatSubtitleLabel(showtime.subtitleType);
  const statusText = !isOpen
    ? formatShowtimeStateLabel(showtime.state)
    : isSoldOut
      ? 'Hết vé'
      : showtime.availableSeatsCount !== undefined
        ? `Còn ${showtime.availableSeatsCount} ghế`
        : 'Đang mở bán';

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-disabled={isDisabled}
      aria-pressed={selected}
      onClick={() => {
        if (!isDisabled) {
          onSelect(showtime);
        }
      }}
      className={cn(
        'flex min-h-[56px] min-w-[144px] flex-col items-start justify-between rounded-lg border px-3.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
        isDisabled
          ? 'cursor-not-allowed border-[#D7C4B0] bg-[#E5D2BC]/55 text-[#5C4433]'
          : selected
            ? 'border-[#D56301] bg-[#261305] text-[#FFF9F3] ring-2 ring-[#D56301]'
            : 'border-[#8B7265] bg-white text-[#261305] hover:border-[#B85200] hover:bg-[#FFF2E2]',
      )}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="text-base font-bold tabular-nums">
          {formatShowtimeTime(showtime.startsAt)}
        </span>
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] font-semibold',
            selected
              ? 'bg-[#371E0B] text-[#F4B057]'
              : isDisabled
                ? 'bg-[#D7C4B0]/70 text-[#5C4433]'
                : 'bg-[#F2DFCA] text-[#261305]',
          )}
        >
          {showtime.format}
          {subtitleLabel ? ` • ${subtitleLabel}` : ''}
        </span>
      </div>

      <div className="mt-1 flex w-full items-center justify-between gap-2 text-xs">
        <span className={cn(selected ? 'text-[#FFF9F3]/85' : 'text-[#5C4433]')}>{statusText}</span>
        {showtime.minPriceVnd !== null && showtime.minPriceVnd !== undefined && (
          <span className={cn('font-semibold', selected ? 'text-[#F4B057]' : 'text-[#9A4600]')}>
            {formatVnd(showtime.minPriceVnd)}
          </span>
        )}
      </div>
    </button>
  );
}

