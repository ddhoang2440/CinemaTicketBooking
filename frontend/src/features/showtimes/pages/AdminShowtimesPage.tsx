import { CalendarPlus, DollarSign, Edit3, RefreshCw, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorState } from '@/components/feedback/ErrorState';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import {
  SEAT_TYPES,
  SHOWTIME_FORMATS,
  SHOWTIME_STATES,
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
  formatShowtimeDate,
  formatShowtimeStateLabel,
  formatShowtimeTime,
  formatSubtitleLabel,
  formatVnd,
  VALID_SHOWTIME_TRANSITIONS,
} from '@/features/showtimes/utils/formatters';
import { useAuth } from '@/lib/auth/useAuth';

function toUtcIsoFromLocalInput(localValue: string): string {
  // datetime-local represents browser local wall time; convert cleanly to UTC ISO-8601
  const date = new Date(localValue);
  return Number.isNaN(date.getTime()) ? localValue : date.toISOString();
}

export function AdminShowtimesPage() {
  const { user } = useAuth();
  const canEditPrices = user?.role === 'manager' || user?.role === 'admin';

  const [movies, setMovies] = useState<MovieOption[]>([]);
  const [cinemas, setCinemas] = useState<CinemaOption[]>([]);
  const [auditoriums, setAuditoriums] = useState<AuditoriumOption[]>([]);

  const [filterCinemaId, setFilterCinemaId] = useState(() => user?.cinemaId ?? '');
  const [filterState, setFilterState] = useState<ShowtimeState | ''>('');
  const [showtimes, setShowtimes] = useState<ShowtimeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Create form state
  const [createOpen, setCreateOpen] = useState(false);
  const [createMovieId, setCreateMovieId] = useState('');
  const [createCinemaId, setCreateCinemaId] = useState(() => user?.cinemaId ?? '');
  const [createAuditoriumId, setCreateAuditoriumId] = useState('');
  const [createStartsAt, setCreateStartsAt] = useState('');
  const [createFormat, setCreateFormat] = useState<ShowtimeFormat>('2D');
  const [createSubtitle, setCreateSubtitle] = useState<SubtitleType>('subtitled');
  const [createState, setCreateState] = useState<'draft' | 'on_sale'>('draft');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Action feedback
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Pricing editor state
  const [pricingShowtime, setPricingShowtime] = useState<ShowtimeDto | null>(null);
  const [priceInputs, setPriceInputs] = useState<Record<SeatType, string>>({
    standard: '',
    vip: '',
    couple: '',
  });
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);

  // Edit showtime format/subtitle modal state
  const [editingShowtime, setEditingShowtime] = useState<ShowtimeDto | null>(null);
  const [editFormat, setEditFormat] = useState<ShowtimeFormat>('2D');
  const [editSubtitle, setEditSubtitle] = useState<SubtitleType>('subtitled');
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([showtimesApi.listMovies(), showtimesApi.listCinemas()])
      .then(([mRes, cRes]) => {
        if (!active) return;
        setMovies(mRes.data);
        setCinemas(cRes.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!createCinemaId) {
      setAuditoriums([]);
      setCreateAuditoriumId('');
      return;
    }
    let active = true;
    showtimesApi
      .listAuditoriumsByCinema(createCinemaId)
      .then((res) => {
        if (!active) return;
        setAuditoriums(res.data);
        setCreateAuditoriumId(res.data[0]?.id ?? '');
      })
      .catch(() => {
        if (active) setAuditoriums([]);
      });
    return () => {
      active = false;
    };
  }, [createCinemaId]);

  const loadShowtimes = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const res = await showtimesApi.listShowtimes({
        cinemaId: filterCinemaId || undefined,
        state: filterState || undefined,
        pageSize: 100,
      });
      setShowtimes(res.data);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Không thể tải danh sách suất chiếu.');
    } finally {
      setLoading(false);
    }
  }, [filterCinemaId, filterState]);

  useEffect(() => {
    void loadShowtimes();
  }, [loadShowtimes]);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setActionMessage(null);
    if (!createMovieId || !createAuditoriumId || !createStartsAt) {
      setCreateError('Vui lòng chọn đầy đủ phim, phòng chiếu và thời gian bắt đầu.');
      return;
    }

    setCreateSubmitting(true);
    try {
      await showtimesApi.createShowtime({
        movieId: createMovieId,
        cinemaId: createCinemaId || undefined,
        auditoriumId: createAuditoriumId,
        startsAt: toUtcIsoFromLocalInput(createStartsAt),
        format: createFormat,
        subtitleType: createSubtitle,
        state: createState,
      });
      setCreateOpen(false);
      setActionMessage('Tạo suất chiếu mới thành công.');
      await loadShowtimes();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Không thể tạo suất chiếu.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleTransitionState = async (showtimeId: string, nextState: ShowtimeState) => {
    setActionError(null);
    setActionMessage(null);
    try {
      if (nextState === 'cancelled') {
        await showtimesApi.cancelShowtime(showtimeId);
      } else {
        await showtimesApi.transitionShowtimeState(showtimeId, nextState);
      }
      setActionMessage(`Đã chuyển trạng thái suất chiếu sang "${formatShowtimeStateLabel(nextState)}".`);
      await loadShowtimes();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể chuyển trạng thái suất chiếu.');
    }
  };

  const openPricingEditor = async (st: ShowtimeDto) => {
    setPricingShowtime(st);
    setPricingError(null);
    setPricingLoading(true);
    setPriceInputs({ standard: '', vip: '', couple: '' });
    try {
      const res = await showtimesApi.getShowtimePrices(st.id);
      const next: Record<SeatType, string> = { standard: '', vip: '', couple: '' };
      for (const p of res.data) {
        next[p.seatType] = String(p.amountVnd);
      }
      setPriceInputs(next);
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Không thể tải cấu hình giá vé.');
    } finally {
      setPricingLoading(false);
    }
  };

  const handleSavePricing = async (e: FormEvent) => {
    e.preventDefault();
    if (!pricingShowtime || !canEditPrices) return;
    setPricingError(null);

    const prices: Array<{ seatType: SeatType; amountVnd: number }> = [];
    for (const seatType of SEAT_TYPES) {
      const raw = priceInputs[seatType].trim();
      if (!raw) continue;
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 0) {
        setPricingError(`Giá vé ${seatType} phải là số nguyên không âm (VNĐ).`);
        return;
      }
      prices.push({ seatType, amountVnd: num });
    }

    if (prices.length === 0) {
      setPricingError('Nhập ít nhất một loại giá vé.');
      return;
    }

    setPricingSaving(true);
    try {
      await showtimesApi.upsertShowtimePrices(pricingShowtime.id, { prices });
      setPricingShowtime(null);
      setActionMessage('Cập nhật giá vé thành công.');
      await loadShowtimes();
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Không thể lưu giá vé.');
    } finally {
      setPricingSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingShowtime) return;
    setActionError(null);
    setEditSaving(true);
    try {
      await showtimesApi.updateShowtime(editingShowtime.id, {
        format: editFormat,
        subtitleType: editSubtitle,
      });
      setEditingShowtime(null);
      setActionMessage('Cập nhật thông tin suất chiếu thành công.');
      await loadShowtimes();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật suất chiếu.');
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#261305]">Quản lý Lịch chiếu &amp; Giá vé</h1>
          <p className="text-sm text-[#5C4433]">
            Tạo lịch chiếu (buffer vệ sinh 15 phút), chuyển trạng thái mở bán và cấu hình giá vé VNĐ.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadShowtimes();
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D7C4B0] bg-white px-3 text-xs font-semibold text-[#261305] hover:bg-[#F2DFCA]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tải lại</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateOpen((v) => !v);
              setCreateError(null);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            <span>Tạo suất chiếu</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900"
        >
          {actionMessage}
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800"
        >
          {actionError}
        </div>
      )}

      {/* Create Showtime Form */}
      {createOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl border border-[#D7C4B0] bg-white p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-[#261305]">Tạo suất chiếu mới</h2>
          {createError && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {createError}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="create-movie" className="mb-1 block text-xs font-semibold">
                Phim
              </label>
              <select
                id="create-movie"
                value={createMovieId}
                onChange={(e) => setCreateMovieId(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                <option value="">Chọn phim</option>
                {movies.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.durationMin}p)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-cinema" className="mb-1 block text-xs font-semibold">
                Rạp chiếu
              </label>
              <select
                id="create-cinema"
                value={createCinemaId}
                onChange={(e) => setCreateCinemaId(e.target.value)}
                required
                disabled={Boolean(user?.cinemaId)}
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm disabled:bg-[#F2DFCA]/40"
              >
                <option value="">Chọn rạp</option>
                {cinemas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-auditorium" className="mb-1 block text-xs font-semibold">
                Phòng chiếu
              </label>
              <select
                id="create-auditorium"
                value={createAuditoriumId}
                onChange={(e) => setCreateAuditoriumId(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                <option value="">Chọn phòng</option>
                {auditoriums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.supportedFormats.join(', ')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-starts-at" className="mb-1 block text-xs font-semibold">
                Giờ bắt đầu
              </label>
              <input
                id="create-starts-at"
                type="datetime-local"
                value={createStartsAt}
                onChange={(e) => setCreateStartsAt(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="create-format" className="mb-1 block text-xs font-semibold">
                Định dạng
              </label>
              <select
                id="create-format"
                value={createFormat}
                onChange={(e) => setCreateFormat(e.target.value as ShowtimeFormat)}
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                {SHOWTIME_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-subtitle" className="mb-1 block text-xs font-semibold">
                Phụ đề / Lồng tiếng
              </label>
              <select
                id="create-subtitle"
                value={createSubtitle}
                onChange={(e) => setCreateSubtitle(e.target.value as SubtitleType)}
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                {SUBTITLE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {formatSubtitleLabel(st) ?? st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={createState === 'on_sale'}
                onChange={(e) => setCreateState(e.target.checked ? 'on_sale' : 'draft')}
              />
              <span>Mở bán ngay (on_sale)</span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-9 rounded-lg border border-[#D7C4B0] px-4 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={createSubmitting}
                className="h-9 rounded-lg bg-[#B85200] px-4 text-xs font-semibold text-[#FFF9F3] hover:bg-[#9A4600] disabled:opacity-60"
              >
                {createSubmitting ? 'Đang tạo...' : 'Lưu suất chiếu'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-xl border border-[#D7C4B0] bg-[#F2DFCA]/35 p-4">
        <select
          aria-label="Lọc theo rạp"
          value={filterCinemaId}
          onChange={(e) => setFilterCinemaId(e.target.value)}
          disabled={Boolean(user?.cinemaId)}
          className="h-10 rounded-lg border border-[#8B7265] bg-white px-3 text-sm disabled:bg-[#F2DFCA]/40"
        >
          <option value="">Tất cả rạp</option>
          {cinemas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Lọc theo trạng thái"
          value={filterState}
          onChange={(e) => setFilterState(e.target.value as ShowtimeState | '')}
          className="h-10 rounded-lg border border-[#8B7265] bg-white px-3 text-sm"
        >
          <option value="">Tất cả trạng thái</option>
          {SHOWTIME_STATES.map((st) => (
            <option key={st} value={st}>
              {formatShowtimeStateLabel(st)}
            </option>
          ))}
        </select>
      </div>

      {/* Showtimes Table */}
      {loading ? (
        <div aria-busy="true" className="h-48 rounded-xl bg-[#F2DFCA]/60" />
      ) : listError ? (
        <ErrorState title="Lỗi tải lịch chiếu" message={listError} onRetry={() => void loadShowtimes()} />
      ) : showtimes.length === 0 ? (
        <div className="rounded-xl border border-[#D7C4B0] bg-white p-6 text-center text-sm text-[#5C4433]">
          Chưa có suất chiếu nào phù hợp bộ lọc.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#D7C4B0] bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[#E5D2BC] bg-[#F2DFCA]/45 text-xs uppercase text-[#5C4433]">
              <tr>
                <th className="px-4 py-3">Phim / Rạp</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Định dạng</th>
                <th className="px-4 py-3">Ghế trống / Giá min</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5D2BC]">
              {showtimes.map((st) => {
                const transitions = VALID_SHOWTIME_TRANSITIONS[st.state];
                return (
                  <tr key={st.id} className="hover:bg-[#FFF9F3]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#261305]">{st.movieTitle ?? st.movieId}</p>
                      <p className="text-xs text-[#5C4433]">
                        {st.cinemaName ?? st.cinemaId}
                        {st.auditoriumName ? ` • ${st.auditoriumName}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <p className="font-semibold">{formatShowtimeTime(st.startsAt)}</p>
                      <p className="text-xs text-[#5C4433]">{formatShowtimeDate(st.startsAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-[#F2DFCA] px-2 py-0.5 text-xs font-semibold">
                        {st.format}
                      </span>
                      {st.subtitleType && (
                        <p className="mt-1 text-xs text-[#5C4433]">
                          {formatSubtitleLabel(st.subtitleType)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p>{st.availableSeatsCount ?? '--'} ghế</p>
                      <p className="font-semibold text-[#9A4600]">
                        {st.minPriceVnd !== null && st.minPriceVnd !== undefined
                          ? formatVnd(st.minPriceVnd)
                          : 'Chưa có giá'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded-full border border-[#D7C4B0] px-2.5 py-0.5 text-xs font-semibold">
                        {formatShowtimeStateLabel(st.state)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingShowtime(st);
                            setEditFormat(st.format);
                            setEditSubtitle(st.subtitleType ?? 'subtitled');
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded border border-[#D7C4B0] px-2 text-xs font-medium hover:bg-[#F2DFCA]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void openPricingEditor(st);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded border border-[#D7C4B0] px-2 text-xs font-medium hover:bg-[#F2DFCA]"
                        >
                          <DollarSign className="h-3 w-3" aria-hidden="true" />
                          <span>Giá vé</span>
                        </button>
                        {transitions.map((nextState) => (
                          <button
                            key={nextState}
                            type="button"
                            onClick={() => {
                              void handleTransitionState(st.id, nextState);
                            }}
                            className={
                              nextState === 'cancelled'
                                ? 'inline-flex h-8 items-center gap-1 rounded border border-red-300 px-2 text-xs font-semibold text-red-700 hover:bg-red-50'
                                : 'inline-flex h-8 items-center rounded bg-[#261305] px-2.5 text-xs font-semibold text-[#FFF9F3] hover:bg-[#371E0B]'
                            }
                          >
                            {nextState === 'cancelled' && (
                              <XCircle className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{formatShowtimeStateLabel(nextState)}</span>
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Showtime Panel */}
      {editingShowtime && (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-xl border border-[#261305] bg-white p-5 space-y-3"
        >
          <h2 className="text-base font-bold">
            Chỉnh sửa suất chiếu: {editingShowtime.movieTitle ?? editingShowtime.id}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-format" className="mb-1 block text-xs font-semibold">
                Định dạng
              </label>
              <select
                id="edit-format"
                value={editFormat}
                onChange={(e) => setEditFormat(e.target.value as ShowtimeFormat)}
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                {SHOWTIME_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-subtitle" className="mb-1 block text-xs font-semibold">
                Phụ đề / Lồng tiếng
              </label>
              <select
                id="edit-subtitle"
                value={editSubtitle}
                onChange={(e) => setEditSubtitle(e.target.value as SubtitleType)}
                className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm"
              >
                {SUBTITLE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {formatSubtitleLabel(st) ?? st}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingShowtime(null)}
              className="h-9 rounded-lg border border-[#D7C4B0] px-4 text-xs font-semibold"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={editSaving}
              className="h-9 rounded-lg bg-[#B85200] px-4 text-xs font-semibold text-[#FFF9F3]"
            >
              {editSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      )}

      {/* Pricing Editor Panel */}
      {pricingShowtime && (
        <form
          onSubmit={handleSavePricing}
          className="rounded-xl border border-[#261305] bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">
              Cấu hình giá vé (VNĐ) — {pricingShowtime.movieTitle ?? pricingShowtime.id} (
              {formatShowtimeTime(pricingShowtime.startsAt)})
            </h2>
            {!canEditPrices && (
              <span className="rounded bg-[#FFF2E2] px-2 py-0.5 text-xs font-semibold text-[#9A4600]">
                Chỉ Manager / Admin được sửa giá
              </span>
            )}
          </div>

          {pricingError && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {pricingError}
            </p>
          )}

          {pricingLoading ? (
            <p className="text-xs text-[#5C4433]">Đang tải giá vé...</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {SEAT_TYPES.map((seatType) => (
                <div key={seatType}>
                  <label htmlFor={`price-${seatType}`} className="mb-1 block text-xs font-semibold uppercase">
                    Giá ghế {seatType} (VNĐ)
                  </label>
                  <input
                    id={`price-${seatType}`}
                    type="number"
                    min={0}
                    step={1000}
                    disabled={!canEditPrices}
                    value={priceInputs[seatType]}
                    onChange={(e) =>
                      setPriceInputs((prev) => ({ ...prev, [seatType]: e.target.value }))
                    }
                    placeholder="Ví dụ: 95000"
                    className="h-10 w-full rounded-lg border border-[#8B7265] px-3 text-sm disabled:bg-[#F2DFCA]/40"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPricingShowtime(null)}
              className="h-9 rounded-lg border border-[#D7C4B0] px-4 text-xs font-semibold"
            >
              Đóng
            </button>
            {canEditPrices && (
              <button
                type="submit"
                disabled={pricingSaving}
                className="h-9 rounded-lg bg-[#B85200] px-4 text-xs font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
              >
                {pricingSaving ? 'Đang lưu...' : 'Lưu giá vé'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

