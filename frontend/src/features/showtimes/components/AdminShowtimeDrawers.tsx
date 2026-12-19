import { AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ADMIN_BTN_PRIMARY_CLASS,
  ADMIN_BTN_SECONDARY_CLASS,
  ADMIN_FIELD_CLASS,
  AdminConfirmDialog,
  AdminDrawer,
} from '@/components/admin';
import {
  SEAT_TYPES,
  SHOWTIME_FORMATS,
  SUBTITLE_TYPES,
  type AuditoriumOption,
  type CinemaOption,
  type MovieOption,
  type SeatType,
  type ShowtimeDto,
  type ShowtimeFormat,
  type ShowtimeState,
  type SubtitleType,
} from '@/features/showtimes/types';
import {
  formatShowtimeStateLabel,
  formatSubtitleLabel,
  formatVnd,
  VALID_SHOWTIME_TRANSITIONS,
} from '@/features/showtimes/utils/formatters';
import { cn } from '@/lib/utils/cn';

const SEAT_LABELS: Record<SeatType, string> = {
  standard: 'Ghế thường (Standard)',
  vip: 'Ghế VIP',
  couple: 'Ghế đôi (Couple)',
};

const INPUT_CLASS = ADMIN_FIELD_CLASS;

function getVietnamDateAndTimeParts(utcIso: string): { date: string; time: string } {
  const parsed = new Date(utcIso);
  if (Number.isNaN(parsed.getTime())) return { date: '', time: '' };
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
  return { date, time };
}

function toVietnamUtcIso(dateStr: string, timeStr: string): string {
  const parsed = new Date(`${dateStr}T${timeStr}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export interface ShowtimeFormDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialShowtime: ShowtimeDto | null;
  movies: MovieOption[];
  cinemas: CinemaOption[];
  auditoriums: AuditoriumOption[];
  scopedCinemaId: string | null;
  submitting: boolean;
  serverError: string | null;
  onCinemaChange: (cinemaId: string) => void;
  onClose: () => void;
  onSubmitCreate: (payload: {
    movieId: string;
    cinemaId?: string;
    auditoriumId: string;
    startsAt: string;
    format: ShowtimeFormat;
    subtitleType: SubtitleType;
    state: 'draft' | 'on_sale';
  }) => Promise<void>;
  onSubmitEdit: (
    showtimeId: string,
    payload: {
      startsAt?: string;
      format?: ShowtimeFormat;
      subtitleType?: SubtitleType;
      state?: ShowtimeState;
    },
  ) => Promise<void>;
}

export function ShowtimeFormDrawer({
  open,
  mode,
  initialShowtime,
  movies,
  cinemas,
  auditoriums,
  scopedCinemaId,
  submitting,
  serverError,
  onCinemaChange,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}: ShowtimeFormDrawerProps) {
  const [movieId, setMovieId] = useState('');
  const [cinemaId, setCinemaId] = useState('');
  const [auditoriumId, setAuditoriumId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('18:00');
  const [format, setFormat] = useState<ShowtimeFormat>('2D');
  const [subtitleType, setSubtitleType] = useState<SubtitleType>('subtitled');
  const [state, setState] = useState<ShowtimeState>('draft');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    if (mode === 'edit' && initialShowtime) {
      const parts = getVietnamDateAndTimeParts(initialShowtime.startsAt);
      setMovieId(initialShowtime.movieId);
      setCinemaId(initialShowtime.cinemaId);
      setAuditoriumId(initialShowtime.auditoriumId);
      setDate(parts.date);
      setTime(parts.time);
      setFormat(initialShowtime.format);
      setSubtitleType(initialShowtime.subtitleType ?? 'subtitled');
      setState(initialShowtime.state);
    } else {
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
      const tomorrowDate = getVietnamDateAndTimeParts(tomorrow.toISOString()).date;
      setMovieId('');
      const initialCinema = scopedCinemaId ?? '';
      setCinemaId(initialCinema);
      if (initialCinema) onCinemaChange(initialCinema);
      setAuditoriumId('');
      setDate(tomorrowDate);
      setTime('18:00');
      setFormat('2D');
      setSubtitleType('subtitled');
      setState('draft');
    }
  }, [open, mode, initialShowtime, scopedCinemaId, onCinemaChange]);

  useEffect(() => {
    if (mode === 'create' && auditoriums.length > 0 && !auditoriums.some((a) => a.id === auditoriumId)) {
      setAuditoriumId(auditoriums[0]!.id);
    }
  }, [mode, auditoriums, auditoriumId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const allowedEditStates: ShowtimeState[] = initialShowtime
    ? [initialShowtime.state, ...VALID_SHOWTIME_TRANSITIONS[initialShowtime.state]]
    : ['draft', 'on_sale'];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!date || !time) {
      setLocalError('Vui lòng chọn ngày chiếu và giờ bắt đầu.');
      return;
    }
    const utcIso = toVietnamUtcIso(date, time);
    if (!utcIso) {
      setLocalError('Ngày hoặc giờ bắt đầu không hợp lệ.');
      return;
    }

    if (mode === 'create') {
      if (!movieId || !cinemaId || !auditoriumId) {
        setLocalError('Vui lòng chọn đầy đủ phim, rạp chiếu và phòng chiếu.');
        return;
      }
      await onSubmitCreate({
        movieId,
        cinemaId,
        auditoriumId,
        startsAt: utcIso,
        format,
        subtitleType,
        state: state === 'on_sale' ? 'on_sale' : 'draft',
      });
    } else if (initialShowtime) {
      await onSubmitEdit(initialShowtime.id, {
        startsAt: utcIso,
        format,
        subtitleType,
        state,
      });
    }
  };

  const displayError = localError ?? serverError;

  return (
    <AdminDrawer
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={mode === 'create' ? 'Tạo suất chiếu mới' : 'Chỉnh sửa suất chiếu'}
      subtitle={
        mode === 'create'
          ? 'Tự động áp dụng buffer vệ sinh phòng 15 phút theo quy tắc hệ thống.'
          : (initialShowtime?.movieTitle ?? initialShowtime?.id)
      }
      titleId="showtime-drawer-title"
      maxWidthClass="max-w-lg"
      onSubmit={(e) => void handleSubmit(e)}
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className={ADMIN_BTN_SECONDARY_CLASS}
          >
            Hủy
          </button>
          <button type="submit" disabled={submitting} className={ADMIN_BTN_PRIMARY_CLASS}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{mode === 'create' ? 'Lưu suất chiếu' : 'Lưu thay đổi'}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {displayError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{displayError}</span>
          </div>
        )}

            {mode === 'create' ? (
              <>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium text-[#1F2933]">Phim *</span>
                  <select
                    aria-label="Phim"
                    value={movieId}
                    onChange={(e) => setMovieId(e.target.value)}
                    className={INPUT_CLASS}
                    required
                  >
                    <option value="">Chọn phim</option>
                    {movies.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.durationMin} phút)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-sm">
                    <span className="font-medium text-[#1F2933]">Rạp chiếu *</span>
                    <select
                      aria-label="Rạp chiếu"
                      value={cinemaId}
                      disabled={Boolean(scopedCinemaId)}
                      onChange={(e) => {
                        setCinemaId(e.target.value);
                        onCinemaChange(e.target.value);
                      }}
                      className={INPUT_CLASS}
                      required
                    >
                      <option value="">Chọn rạp</option>
                      {cinemas.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-sm">
                    <span className="font-medium text-[#1F2933]">Phòng chiếu *</span>
                    <select
                      aria-label="Phòng chiếu"
                      value={auditoriumId}
                      onChange={(e) => setAuditoriumId(e.target.value)}
                      className={INPUT_CLASS}
                      required
                    >
                      <option value="">Chọn phòng</option>
                      {auditoriums.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.totalSeats} ghế)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] p-3.5 text-xs text-[#697586]">
                <p className="font-semibold text-[#1F2933]">
                  {initialShowtime?.movieTitle ?? 'Phim đã chọn'}
                </p>
                <p className="mt-0.5">
                  {initialShowtime?.cinemaName} • {initialShowtime?.auditoriumName}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#1F2933]">Ngày chiếu *</span>
                <input
                  aria-label="Ngày chiếu"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={INPUT_CLASS}
                  required
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#1F2933]">Giờ bắt đầu (ICT) *</span>
                <input
                  aria-label="Giờ bắt đầu"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className={INPUT_CLASS}
                  required
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#1F2933]">Định dạng *</span>
                <select
                  aria-label="Định dạng"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ShowtimeFormat)}
                  className={INPUT_CLASS}
                >
                  {SHOWTIME_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#1F2933]">Phụ đề / Lồng tiếng</span>
                <select
                  aria-label="Phụ đề / Lồng tiếng"
                  value={subtitleType}
                  onChange={(e) => setSubtitleType(e.target.value as SubtitleType)}
                  className={INPUT_CLASS}
                >
                  {SUBTITLE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {formatSubtitleLabel(st)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-[#1F2933]">Trạng thái</span>
              <select
                aria-label="Trạng thái"
                value={state}
                onChange={(e) => setState(e.target.value as ShowtimeState)}
                className={INPUT_CLASS}
              >
                {allowedEditStates.map((st) => (
                  <option key={st} value={st}>
                    {formatShowtimeStateLabel(st)}
                  </option>
                ))}
              </select>
            </label>
          </div>
    </AdminDrawer>
  );
}

export interface TicketPricingDrawerProps {
  showtime: ShowtimeDto | null;
  canEditPrices: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  priceInputs: Record<SeatType, string>;
  onChangePrice: (seatType: SeatType, value: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function TicketPricingDrawer({
  showtime,
  canEditPrices,
  loading,
  saving,
  error,
  priceInputs,
  onChangePrice,
  onClose,
  onSubmit,
}: TicketPricingDrawerProps) {
  if (!showtime) return null;

  return (
    <AdminDrawer
      open={Boolean(showtime)}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Cấu hình giá vé (VNĐ)"
      subtitle={`${showtime.movieTitle ?? showtime.id} • ${showtime.format}`}
      titleId="pricing-drawer-title"
      maxWidthClass="max-w-md"
      onSubmit={onSubmit}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className={ADMIN_BTN_SECONDARY_CLASS}
          >
            Đóng
          </button>
          {canEditPrices && (
            <button
              type="submit"
              disabled={saving || loading}
              className={ADMIN_BTN_PRIMARY_CLASS}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Lưu giá vé</span>
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
            {!canEditPrices && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                Chỉ Manager hoặc Admin mới có quyền cập nhật giá vé.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {loading ? (
              <div className="space-y-3" aria-busy="true">
                <div className="h-16 animate-pulse rounded-lg bg-[#F8F9FA]" />
                <div className="h-16 animate-pulse rounded-lg bg-[#F8F9FA]" />
                <div className="h-16 animate-pulse rounded-lg bg-[#F8F9FA]" />
              </div>
            ) : (
              SEAT_TYPES.map((seatType) => {
                const rawVal = priceInputs[seatType];
                const numVal = Number(rawVal);
                const preview =
                  rawVal.trim() !== '' && Number.isInteger(numVal) && numVal >= 0
                    ? formatVnd(numVal)
                    : null;
                return (
                  <label key={seatType} className="block space-y-1.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#1F2933]">{SEAT_LABELS[seatType]}</span>
                      {preview && (
                        <span className="text-xs font-medium text-[#697586]">{preview}</span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        disabled={!canEditPrices || saving}
                        value={rawVal}
                        onChange={(e) => onChangePrice(seatType, e.target.value)}
                        placeholder="Ví dụ: 95000"
                        className={cn(INPUT_CLASS, 'pr-14')}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#697586]">
                        VNĐ
                      </span>
                    </div>
                  </label>
                );
              })
            )}
          </div>
    </AdminDrawer>
  );
}

export interface ConfirmStateDialogProps {
  pendingAction: {
    showtime: ShowtimeDto;
    targetState: ShowtimeState;
  } | null;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmStateDialog({
  pendingAction,
  submitting,
  onCancel,
  onConfirm,
}: ConfirmStateDialogProps) {
  if (!pendingAction) return null;
  const isCancelAction = pendingAction.targetState === 'cancelled';

  return (
    <AdminConfirmDialog
      open={Boolean(pendingAction)}
      titleId="confirm-state-title"
      title={
        isCancelAction
          ? 'Xác nhận hủy suất chiếu'
          : `Chuyển trạng thái sang "${formatShowtimeStateLabel(pendingAction.targetState)}"`
      }
      description={
        isCancelAction
          ? `Bạn có chắc muốn hủy suất chiếu "${pendingAction.showtime.movieTitle ?? pendingAction.showtime.id}"? Thao tác này không thể hoàn tác.`
          : `Xác nhận cập nhật trạng thái suất chiếu "${pendingAction.showtime.movieTitle ?? pendingAction.showtime.id}" sang ${formatShowtimeStateLabel(pendingAction.targetState)}.`
      }
      tone={isCancelAction ? 'danger' : 'neutral'}
      confirmLabel="Xác nhận"
      cancelLabel="Quay lại"
      loading={submitting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

