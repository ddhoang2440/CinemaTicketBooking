import {
  AlertCircle,
  CalendarClock,
  Plus,
  RotateCcw,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ADMIN_BTN_PRIMARY_CLASS,
  ADMIN_FIELD_CLASS,
  AdminPageHeader,
  AdminStatCard,
  AdminToast,
} from '@/components/admin';
import { ErrorState } from '@/components/feedback/ErrorState';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import {
  ConfirmStateDialog,
  ShowtimeFormDrawer,
  TicketPricingDrawer,
} from '@/features/showtimes/components/AdminShowtimeDrawers';
import { AdminShowtimesTable } from '@/features/showtimes/components/AdminShowtimesTable';
import {
  SEAT_TYPES,
  SHOWTIME_STATES,
  type AuditoriumOption,
  type CinemaOption,
  type MovieOption,
  type SeatType,
  type ShowtimeDto,
  type ShowtimeFormat,
  type ShowtimeState,
  type SubtitleType,
} from '@/features/showtimes/types';
import { formatShowtimeStateLabel } from '@/features/showtimes/utils/formatters';
import { useAuth } from '@/lib/auth/useAuth';

const PAGE_SIZE = 15;

export function AdminShowtimesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const canWriteShowtimes =
    user?.role === 'staff' || user?.role === 'manager' || user?.role === 'admin';
  const canEditPrices = user?.role === 'manager' || user?.role === 'admin';
  const scopedCinemaId = user?.cinemaId ?? null;

  // Catalog state
  const [movies, setMovies] = useState<MovieOption[]>([]);
  const [cinemas, setCinemas] = useState<CinemaOption[]>([]);
  const [drawerAuditoriums, setDrawerAuditoriums] = useState<AuditoriumOption[]>([]);

  // Filter state initialized from URL query params & cinema scope
  const [searchText, setSearchText] = useState(() => searchParams.get('q') ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('q') ?? '');
  const [filterCinemaId, setFilterCinemaId] = useState(
    () => scopedCinemaId ?? searchParams.get('cinemaId') ?? '',
  );
  const [filterMovieId, setFilterMovieId] = useState(() => searchParams.get('movieId') ?? '');
  const [filterDate, setFilterDate] = useState(() => searchParams.get('date') ?? '');
  const [filterState, setFilterState] = useState<ShowtimeState | ''>(
    () => (searchParams.get('state') as ShowtimeState | null) ?? '',
  );
  const [page, setPage] = useState(() => {
    const raw = Number(searchParams.get('page') ?? '1');
    return Number.isInteger(raw) && raw > 0 ? raw : 1;
  });

  // Showtimes list & pagination metadata
  const [showtimes, setShowtimes] = useState<ShowtimeDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Toast & action error feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create / Edit drawer state
  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [formDrawerMode, setFormDrawerMode] = useState<'create' | 'edit'>('create');
  const [editingShowtime, setEditingShowtime] = useState<ShowtimeDto | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formServerError, setFormServerError] = useState<string | null>(null);

  // Pricing drawer state
  const [pricingShowtime, setPricingShowtime] = useState<ShowtimeDto | null>(null);
  const [priceInputs, setPriceInputs] = useState<Record<SeatType, string>>({
    standard: '',
    vip: '',
    couple: '',
  });
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);

  // State transition confirmation dialog
  const [pendingStateAction, setPendingStateAction] = useState<{
    showtime: ShowtimeDto;
    targetState: ShowtimeState;
  } | null>(null);
  const [stateUpdating, setStateUpdating] = useState(false);

  // Debounce search text
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchText.trim().toLowerCase());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Sync URL query params cleanly
  useEffect(() => {
    const next = new URLSearchParams();
    if (!scopedCinemaId && filterCinemaId) next.set('cinemaId', filterCinemaId);
    if (filterMovieId) next.set('movieId', filterMovieId);
    if (filterDate) next.set('date', filterDate);
    if (filterState) next.set('state', filterState);
    if (debouncedSearch) next.set('q', debouncedSearch);
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [
    scopedCinemaId,
    filterCinemaId,
    filterMovieId,
    filterDate,
    filterState,
    debouncedSearch,
    page,
    setSearchParams,
  ]);

  // Load catalog movies & cinemas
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

  const handleLoadAuditoriums = useCallback((cinemaId: string) => {
    if (!cinemaId) {
      setDrawerAuditoriums([]);
      return;
    }
    showtimesApi
      .listAuditoriumsByCinema(cinemaId)
      .then((res) => {
        setDrawerAuditoriums(res.data);
      })
      .catch(() => {
        setDrawerAuditoriums([]);
      });
  }, []);

  const loadShowtimes = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const res = await showtimesApi.listShowtimes({
        cinemaId: filterCinemaId || undefined,
        movieId: filterMovieId || undefined,
        date: filterDate || undefined,
        state: filterState || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setShowtimes(res.data);
      const meta = res.meta as { total?: number; totalPages?: number } | undefined;
      setTotal(meta?.total ?? res.data.length);
      setTotalPages(meta?.totalPages ?? 1);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Không thể tải danh sách suất chiếu.');
    } finally {
      setLoading(false);
    }
  }, [filterCinemaId, filterMovieId, filterDate, filterState, page]);

  useEffect(() => {
    void loadShowtimes();
  }, [loadShowtimes]);

  const moviesById = useMemo(() => new Map(movies.map((m) => [m.id, m])), [movies]);

  const filteredShowtimes = useMemo(() => {
    if (!debouncedSearch) return showtimes;
    return showtimes.filter((st) => {
      const movieTitle = (st.movieTitle ?? moviesById.get(st.movieId)?.title ?? '').toLowerCase();
      const cinemaName = (st.cinemaName ?? '').toLowerCase();
      const roomName = (st.auditoriumName ?? '').toLowerCase();
      return (
        movieTitle.includes(debouncedSearch) ||
        cinemaName.includes(debouncedSearch) ||
        roomName.includes(debouncedSearch)
      );
    });
  }, [showtimes, debouncedSearch, moviesById]);

  const summaryStats = useMemo(() => {
    const nowMs = Date.now();
    const onSaleCount = filteredShowtimes.filter((s) => s.state === 'on_sale').length;
    const upcomingCount = filteredShowtimes.filter(
      (s) =>
        new Date(s.startsAt).getTime() > nowMs &&
        s.state !== 'cancelled' &&
        s.state !== 'completed',
    ).length;
    return {
      totalCount: debouncedSearch ? filteredShowtimes.length : total || filteredShowtimes.length,
      onSaleCount,
      upcomingCount,
    };
  }, [filteredShowtimes, debouncedSearch, total]);

  const hasActiveFilters = Boolean(
    (!scopedCinemaId && filterCinemaId) ||
      filterMovieId ||
      filterDate ||
      filterState ||
      searchText.trim(),
  );

  const handleResetFilters = () => {
    setSearchText('');
    setDebouncedSearch('');
    if (!scopedCinemaId) setFilterCinemaId('');
    setFilterMovieId('');
    setFilterDate('');
    setFilterState('');
    setPage(1);
  };

  // Drawer handlers
  const openCreateDrawer = () => {
    setFormServerError(null);
    setActionError(null);
    setEditingShowtime(null);
    setFormDrawerMode('create');
    setFormDrawerOpen(true);
  };

  const openEditDrawer = (st: ShowtimeDto) => {
    setFormServerError(null);
    setActionError(null);
    setEditingShowtime(st);
    setFormDrawerMode('edit');
    setFormDrawerOpen(true);
  };

  const handleSubmitCreate = async (payload: {
    movieId: string;
    cinemaId?: string;
    auditoriumId: string;
    startsAt: string;
    format: ShowtimeFormat;
    subtitleType: SubtitleType;
    state: 'draft' | 'on_sale';
  }) => {
    setFormSubmitting(true);
    setFormServerError(null);
    try {
      await showtimesApi.createShowtime(payload);
      setFormDrawerOpen(false);
      setToastMessage('Đã tạo suất chiếu mới.');
      await loadShowtimes();
    } catch (err) {
      setFormServerError(err instanceof Error ? err.message : 'Không thể tạo suất chiếu.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSubmitEdit = async (
    showtimeId: string,
    payload: {
      startsAt?: string;
      format?: ShowtimeFormat;
      subtitleType?: SubtitleType;
      state?: ShowtimeState;
    },
  ) => {
    setFormSubmitting(true);
    setFormServerError(null);
    try {
      await showtimesApi.updateShowtime(showtimeId, payload);
      setFormDrawerOpen(false);
      setEditingShowtime(null);
      setToastMessage('Đã cập nhật thông tin suất chiếu.');
      await loadShowtimes();
    } catch (err) {
      setFormServerError(err instanceof Error ? err.message : 'Không thể cập nhật suất chiếu.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleOpenPricing = async (st: ShowtimeDto) => {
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
      setPricingError('Vui lòng nhập ít nhất một loại giá vé.');
      return;
    }

    setPricingSaving(true);
    try {
      await showtimesApi.upsertShowtimePrices(pricingShowtime.id, { prices });
      setPricingShowtime(null);
      setToastMessage('Đã cập nhật giá vé thành công.');
      await loadShowtimes();
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Không thể lưu giá vé.');
    } finally {
      setPricingSaving(false);
    }
  };

  const handleConfirmStateChange = async () => {
    if (!pendingStateAction) return;
    const { showtime, targetState } = pendingStateAction;
    setStateUpdating(true);
    setActionError(null);
    try {
      if (targetState === 'cancelled') {
        await showtimesApi.cancelShowtime(showtime.id);
      } else {
        await showtimesApi.transitionShowtimeState(showtime.id, targetState);
      }
      setPendingStateAction(null);
      setToastMessage(
        targetState === 'cancelled'
          ? 'Đã hủy suất chiếu.'
          : `Đã chuyển trạng thái sang "${formatShowtimeStateLabel(targetState)}".`,
      );
      await loadShowtimes();
    } catch (err) {
      setPendingStateAction(null);
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    } finally {
      setStateUpdating(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* Page Header */}
      <AdminPageHeader
        title="Suất chiếu & Giá vé"
        description="Quản lý lịch chiếu, trạng thái mở bán và cấu hình giá vé."
        action={
          canWriteShowtimes ? (
            <button
              type="button"
              onClick={openCreateDrawer}
              className={ADMIN_BTN_PRIMARY_CLASS}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tạo suất chiếu</span>
            </button>
          ) : undefined
        }
      />

      {/* Floating Toast (does not shift layout) */}
      <AdminToast message={toastMessage} onDismiss={() => setToastMessage(null)} />

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Đóng cảnh báo"
            className="rounded p-0.5 hover:bg-red-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 3 Compact Summary Statistic Cards */}
      <section aria-label="Thống kê nhanh suất chiếu" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          label="Tổng suất chiếu"
          value={summaryStats.totalCount}
          hint="Theo bộ lọc hiện tại"
          icon={<CalendarClock className="h-4 w-4 text-[#697586]" aria-hidden="true" />}
        />
        <AdminStatCard
          label="Đang mở bán"
          value={summaryStats.onSaleCount}
          hint="Trên trang hiện tại"
          icon={<Ticket className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
        />
        <AdminStatCard
          label="Sắp diễn ra"
          value={summaryStats.upcomingCount}
          hint="Chưa khởi chiếu (trang này)"
          icon={<CalendarClock className="h-4 w-4 text-[#A65D42]" aria-hidden="true" />}
        />
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc suất chiếu"
        className="rounded-xl border border-[#E5E7EB] bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-3">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#697586]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm tên phim hoặc rạp"
              placeholder="Tìm phim, rạp hoặc phòng..."
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-sm text-[#1F2933] placeholder:text-[#697586] focus:border-[#A65D42] focus:outline-none focus:ring-2 focus:ring-[#A65D42]/20"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Lọc theo rạp"
              disabled={Boolean(scopedCinemaId)}
              value={filterCinemaId}
              onChange={(e) => {
                setFilterCinemaId(e.target.value);
                setPage(1);
              }}
              className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2933] focus:border-[#A65D42] focus:outline-none disabled:bg-[#F8F9FA] disabled:text-[#697586]"
            >
              <option value="">Tất cả rạp</option>
              {cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Lọc theo phim"
              value={filterMovieId}
              onChange={(e) => {
                setFilterMovieId(e.target.value);
                setPage(1);
              }}
              className={ADMIN_FIELD_CLASS}
            >
              <option value="">Tất cả phim</option>
              {movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <input
              type="date"
              aria-label="Lọc theo ngày chiếu"
              value={filterDate}
              onChange={(e) => {
                setFilterDate(e.target.value);
                setPage(1);
              }}
              className={ADMIN_FIELD_CLASS}
            />
          </div>

          <div className="flex items-center gap-2 lg:col-span-2">
            <select
              aria-label="Lọc theo trạng thái"
              value={filterState}
              onChange={(e) => {
                setFilterState((e.target.value || '') as ShowtimeState | '');
                setPage(1);
              }}
              className={ADMIN_FIELD_CLASS}
            >
              <option value="">Tất cả trạng thái</option>
              {SHOWTIME_STATES.map((st) => (
                <option key={st} value={st}>
                  {formatShowtimeStateLabel(st)}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label="Đặt lại bộ lọc"
                title="Đặt lại bộ lọc"
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[#697586] hover:bg-[#F8F9FA] hover:text-[#1F2933]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Data Table */}
      {listError ? (
        <ErrorState
          title="Không thể tải danh sách suất chiếu"
          message={listError}
          onRetry={() => {
            void loadShowtimes();
          }}
        />
      ) : (
        <AdminShowtimesTable
          showtimes={filteredShowtimes}
          moviesById={moviesById}
          loading={loading && showtimes.length === 0}
          isRefreshing={loading && showtimes.length > 0}
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onEdit={openEditDrawer}
          onOpenPricing={(st) => {
            void handleOpenPricing(st);
          }}
          onRequestStateChange={(showtime, targetState) => {
            setPendingStateAction({ showtime, targetState });
          }}
        />
      )}

      {/* Drawers & Confirmation Dialog */}
      <ShowtimeFormDrawer
        open={formDrawerOpen}
        mode={formDrawerMode}
        initialShowtime={editingShowtime}
        movies={movies}
        cinemas={cinemas}
        auditoriums={drawerAuditoriums}
        scopedCinemaId={scopedCinemaId}
        submitting={formSubmitting}
        serverError={formServerError}
        onCinemaChange={handleLoadAuditoriums}
        onClose={() => setFormDrawerOpen(false)}
        onSubmitCreate={handleSubmitCreate}
        onSubmitEdit={handleSubmitEdit}
      />

      <TicketPricingDrawer
        showtime={pricingShowtime}
        canEditPrices={canEditPrices}
        loading={pricingLoading}
        saving={pricingSaving}
        error={pricingError}
        priceInputs={priceInputs}
        onChangePrice={(seatType, value) =>
          setPriceInputs((prev) => ({ ...prev, [seatType]: value }))
        }
        onClose={() => setPricingShowtime(null)}
        onSubmit={(e) => {
          void handleSavePricing(e);
        }}
      />

      <ConfirmStateDialog
        pendingAction={pendingStateAction}
        submitting={stateUpdating}
        onCancel={() => setPendingStateAction(null)}
        onConfirm={() => {
          void handleConfirmStateChange();
        }}
      />
    </div>
  );
}
