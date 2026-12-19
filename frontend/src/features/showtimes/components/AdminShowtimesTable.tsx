import { DollarSign, Edit3, Film, MoreVertical } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ADMIN_BTN_COMPACT_CLASS,
  AdminStatusBadge,
  AdminTableShell,
  type AdminBadgeTone,
} from '@/components/admin';
import type { MovieOption, ShowtimeDto, ShowtimeState } from '@/features/showtimes/types';
import {
  formatShowtimeDate,
  formatShowtimeStateLabel,
  formatShowtimeTime,
  formatSubtitleLabel,
  formatVnd,
  VALID_SHOWTIME_TRANSITIONS,
} from '@/features/showtimes/utils/formatters';
import { cn } from '@/lib/utils/cn';

const STATE_BADGE_TONES: Record<ShowtimeState, AdminBadgeTone> = {
  draft: 'neutral',
  on_sale: 'success',
  sales_paused: 'warning',
  started: 'info',
  completed: 'neutral',
  cancelled: 'danger',
};

export interface AdminShowtimesTableProps {
  showtimes: ShowtimeDto[];
  moviesById: Map<string, MovieOption>;
  loading: boolean;
  isRefreshing?: boolean;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onEdit: (showtime: ShowtimeDto) => void;
  onOpenPricing: (showtime: ShowtimeDto) => void;
  onRequestStateChange: (showtime: ShowtimeDto, targetState: ShowtimeState) => void;
}

export function AdminShowtimesTable({
  showtimes,
  moviesById,
  loading,
  isRefreshing = false,
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onEdit,
  onOpenPricing,
  onRequestStateChange,
}: AdminShowtimesTableProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  return (
    <AdminTableShell
      containerRef={menuContainerRef}
      loading={loading}
      isRefreshing={isRefreshing}
      isEmpty={showtimes.length === 0}
      emptyTitle="Không tìm thấy suất chiếu nào phù hợp."
      emptyDescription="Thử thay đổi bộ lọc tìm kiếm hoặc tạo suất chiếu mới."
      page={page}
      pageSize={pageSize}
      total={total}
      totalPages={totalPages}
      itemCount={showtimes.length}
      itemLabel="suất chiếu"
      onPageChange={onPageChange}
      desktopTable={
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-[12px] font-semibold uppercase tracking-wide text-[#697586]">
              <th className="px-2.5 py-3.5 2xl:px-4">Phim</th>
              <th className="px-2.5 py-3.5 2xl:px-4">Rạp &amp; Phòng</th>
              <th className="px-2.5 py-3.5 2xl:px-4">Ngày &amp; Giờ chiếu</th>
              <th className="px-2.5 py-3.5 2xl:px-4">Giá vé từ</th>
              <th className="px-2.5 py-3.5 2xl:px-4">Ghế trống</th>
              <th className="px-2.5 py-3.5 2xl:px-4">Trạng thái</th>
              <th className="px-2.5 py-3.5 text-right 2xl:px-4">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] text-sm">
            {showtimes.map((st) => {
              const movie = moviesById.get(st.movieId);
              const subtitle = formatSubtitleLabel(st.subtitleType);
              const validNext = VALID_SHOWTIME_TRANSITIONS[st.state];
              const isMenuOpen = openMenuId === st.id;

              return (
                <tr key={st.id} className="h-[70px] transition-colors hover:bg-[#F8F9FA]/75">
                  {/* Movie */}
                  <td className="px-2.5 py-3 2xl:px-4">
                    <div className="flex items-center gap-2.5 2xl:gap-3">
                      {movie?.posterUrl ? (
                        <img
                          src={movie.posterUrl}
                          alt={st.movieTitle ?? movie.title}
                          className="h-11 w-8 shrink-0 rounded border border-[#E5E7EB] object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-8 shrink-0 items-center justify-center rounded border border-[#E5E7EB] bg-[#F8F9FA] text-[#697586]">
                          <Film className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="max-w-[140px] truncate font-medium text-[#1F2933] 2xl:max-w-[210px]">
                          {st.movieTitle ?? movie?.title ?? st.movieId}
                        </p>
                        <p className="mt-0.5 text-xs text-[#697586]">
                          {st.format}
                          {subtitle ? ` • ${subtitle}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Cinema & Auditorium */}
                  <td className="min-w-[125px] px-2.5 py-3 2xl:px-4">
                    <p className="font-medium text-[#1F2933]">{st.cinemaName ?? st.cinemaId}</p>
                    <p className="mt-0.5 text-xs text-[#697586]">
                      {st.auditoriumName ?? st.auditoriumId}
                    </p>
                  </td>

                  {/* Date & Time */}
                  <td className="px-2.5 py-3 whitespace-nowrap 2xl:px-4">
                    <p className="font-medium tabular-nums text-[#1F2933]">
                      {formatShowtimeTime(st.startsAt)} • {formatShowtimeDate(st.startsAt)}
                    </p>
                    {movie?.durationMin !== undefined && (
                      <p className="mt-0.5 text-xs text-[#697586]">{movie.durationMin} phút</p>
                    )}
                  </td>

                  {/* Starting Price */}
                  <td className="px-2.5 py-3 whitespace-nowrap 2xl:px-4">
                    {st.minPriceVnd != null ? (
                      <span className="font-semibold tabular-nums text-[#1F2933]">
                        {formatVnd(st.minPriceVnd)}
                      </span>
                    ) : (
                      <span className="text-xs text-[#697586]">Chưa cấu hình</span>
                    )}
                  </td>

                  {/* Seat Availability */}
                  <td className="px-2.5 py-3 whitespace-nowrap 2xl:px-4">
                    {st.isSoldOut ? (
                      <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                        Hết vé
                      </span>
                    ) : st.availableSeatsCount !== undefined ? (
                      <span className="text-xs font-medium text-[#1F2933]">
                        Còn {st.availableSeatsCount} ghế
                      </span>
                    ) : (
                      <span className="text-xs text-[#697586]">—</span>
                    )}
                  </td>

                  {/* State */}
                  <td className="px-2.5 py-3 whitespace-nowrap 2xl:px-4">
                    <AdminStatusBadge tone={STATE_BADGE_TONES[st.state]}>
                      {formatShowtimeStateLabel(st.state)}
                    </AdminStatusBadge>
                  </td>

                  {/* Actions */}
                  <td className="px-2.5 py-3 text-right whitespace-nowrap 2xl:px-4">
                    <div className="relative inline-flex items-center justify-end gap-1 2xl:gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(st)}
                        aria-label={`Sửa suất chiếu ${st.movieTitle ?? st.id}`}
                        className={ADMIN_BTN_COMPACT_CLASS}
                      >
                        <Edit3 className="h-3.5 w-3.5 text-[#697586]" aria-hidden="true" />
                        <span>Sửa</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenPricing(st)}
                        aria-label={`Giá vé suất chiếu ${st.movieTitle ?? st.id}`}
                        className={ADMIN_BTN_COMPACT_CLASS}
                      >
                        <DollarSign className="h-3.5 w-3.5 text-[#697586]" aria-hidden="true" />
                        <span>Giá vé</span>
                      </button>

                      {validNext.length > 0 && (
                        <div className="relative">
                          <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={`Thao tác khác cho ${st.movieTitle ?? st.id}`}
                            onClick={() => setOpenMenuId(isMenuOpen ? null : st.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#697586] hover:bg-[#F8F9FA] hover:text-[#1F2933]"
                          >
                            <MoreVertical className="h-4 w-4" aria-hidden="true" />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg"
                            >
                              {validNext.map((nextState) => (
                                <button
                                  key={nextState}
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onRequestStateChange(st, nextState);
                                  }}
                                  className={cn(
                                    'flex w-full items-center px-3 py-2 text-left text-xs font-medium transition-colors',
                                    nextState === 'cancelled'
                                      ? 'text-red-600 hover:bg-red-50'
                                      : 'text-[#1F2933] hover:bg-[#F8F9FA]',
                                  )}
                                >
                                  {nextState === 'cancelled'
                                    ? 'Hủy suất chiếu'
                                    : formatShowtimeStateLabel(nextState)}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      }
      mobileCards={
        <>
          {showtimes.map((st) => {
            const movie = moviesById.get(st.movieId);
            const subtitle = formatSubtitleLabel(st.subtitleType);
            const validNext = VALID_SHOWTIME_TRANSITIONS[st.state];

            return (
              <div key={st.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1F2933]">
                      {st.movieTitle ?? movie?.title ?? st.movieId}
                    </p>
                    <p className="mt-0.5 text-xs text-[#697586]">
                      {st.cinemaName} • {st.auditoriumName}
                    </p>
                  </div>
                  <AdminStatusBadge tone={STATE_BADGE_TONES[st.state]} className="shrink-0 text-[11px]">
                    {formatShowtimeStateLabel(st.state)}
                  </AdminStatusBadge>
                </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#697586]">
                <span className="font-medium text-[#1F2933]">
                  {formatShowtimeTime(st.startsAt)} • {formatShowtimeDate(st.startsAt)}
                </span>
                <span>
                  {st.format}
                  {subtitle ? ` (${subtitle})` : ''}
                </span>
                <span>
                  {st.minPriceVnd != null ? formatVnd(st.minPriceVnd) : 'Chưa cấu hình giá'}
                </span>
                <span>
                  {st.isSoldOut
                    ? 'Hết vé'
                    : st.availableSeatsCount !== undefined
                      ? `Còn ${st.availableSeatsCount} ghế`
                      : ''}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(st)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#1F2933]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sửa</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPricing(st)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#1F2933]"
                >
                  <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Giá vé</span>
                </button>
                {validNext.map((nextState) => (
                  <button
                    key={nextState}
                    type="button"
                    onClick={() => onRequestStateChange(st, nextState)}
                    className={cn(
                      'inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium',
                      nextState === 'cancelled'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-[#E5E7EB] bg-[#F8F9FA] text-[#1F2933]',
                    )}
                  >
                    {nextState === 'cancelled'
                      ? 'Hủy suất chiếu'
                      : formatShowtimeStateLabel(nextState)}
                  </button>
                ))}
              </div>
            </div>
            );
          })}
        </>
      }
    />
  );
}

