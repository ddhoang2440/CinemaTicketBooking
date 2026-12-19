import { RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCinemasQuery } from '@/features/cinemas/api/cinemasApi';
import {
  useMoviesQuery,
  type AgeRating,
  type ListMoviesParams,
  type MovieSortField,
  type MovieStatus,
  type ShowtimeFormat,
} from '@/features/movies/api/moviesApi';
import { MovieAutocompleteInput } from '@/features/movies/components/MovieAutocompleteInput';
import { MovieCard } from '@/features/movies/components/MovieCard';
import { cn } from '@/lib/utils/cn';

type TabKey = 'now_showing' | 'coming_soon';

const TIME_SLOTS = [
  { key: '', label: 'Tất cả khung giờ', from: undefined, to: undefined },
  { key: 'morning', label: 'Sáng (08:00 – 12:00)', from: '08:00', to: '12:00' },
  { key: 'afternoon', label: 'Chiều (12:00 – 17:00)', from: '12:00', to: '17:00' },
  { key: 'evening', label: 'Tối (17:00 – 21:00)', from: '17:00', to: '21:00' },
  { key: 'late', label: 'Muộn (21:00 – 23:59)', from: '21:00', to: '23:59' },
] as const;

const SORT_OPTIONS: Array<{
  key: string;
  label: string;
  sortBy: MovieSortField;
  sortOrder: 'asc' | 'desc';
}> = [
  { key: 'default', label: 'Mặc định (Mới nhất)', sortBy: 'releaseDate', sortOrder: 'desc' },
  { key: 'title_asc', label: 'Tên phim A–Z', sortBy: 'title', sortOrder: 'asc' },
  { key: 'duration_asc', label: 'Thời lượng tăng dần', sortBy: 'durationMin', sortOrder: 'asc' },
  { key: 'duration_desc', label: 'Thời lượng giảm dần', sortBy: 'durationMin', sortOrder: 'desc' },
];

const AGE_RATINGS: AgeRating[] = ['P', 'C13', 'C16', 'C18'];
const GENRE_OPTIONS = [
  'Tình cảm',
  'Hài',
  'Hành động',
  'Hoạt hình',
  'Kinh dị',
  'Tâm lý',
  'Gia đình',
] as const;
const FORMAT_OPTIONS: Array<{ value: '' | ShowtimeFormat; label: string }> = [
  { value: '', label: 'Tất cả định dạng' },
  { value: '2D', label: '2D' },
  { value: '3D', label: '3D' },
  { value: 'IMAX', label: 'IMAX' },
];

export function MovieListingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const tab: TabKey = searchParams.get('status') === 'coming_soon' ? 'coming_soon' : 'now_showing';
  const q = searchParams.get('q') ?? '';
  const cinemaId = searchParams.get('cinemaId') ?? '';
  const date = searchParams.get('date') ?? '';
  const format = (searchParams.get('format') ?? '') as '' | ShowtimeFormat;
  const timeSlotKey = searchParams.get('timeSlot') ?? '';
  const genre = searchParams.get('genre') ?? '';
  const ageRating = (searchParams.get('ageRating') ?? '') as '' | AgeRating;
  const sortKey = searchParams.get('sort') ?? 'default';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const selectedSlot = TIME_SLOTS.find((s) => s.key === timeSlotKey) ?? TIME_SLOTS[0];
  const selectedSort = SORT_OPTIONS.find((s) => s.key === sortKey) ?? SORT_OPTIONS[0]!;

  const updateParam = (updates: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v) {
        next.delete(k);
      } else {
        next.set(k, v);
      }
    }
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    const next = new URLSearchParams();
    if (tab === 'coming_soon') {
      next.set('status', 'coming_soon');
    }
    setSearchParams(next, { replace: true });
  };

  const hasActiveFilters = Boolean(
    q.trim() || cinemaId || date || format || timeSlotKey || genre || ageRating || sortKey !== 'default',
  );

  const queryParams = useMemo<ListMoviesParams>(
    () => ({
      status: tab as MovieStatus,
      q: q.trim() || undefined,
      genre: genre || undefined,
      cinemaId: cinemaId || undefined,
      date: date || undefined,
      format: format || undefined,
      timeFrom: selectedSlot.from,
      timeTo: selectedSlot.to,
      ageRating: ageRating || undefined,
      sortBy: selectedSort.sortBy,
      sortOrder: selectedSort.sortOrder,
      page,
      pageSize: 12,
    }),
    [tab, q, genre, cinemaId, date, format, selectedSlot, ageRating, selectedSort, page],
  );

  const { data: moviesRes, isLoading, isError, refetch } = useMoviesQuery(queryParams);
  const { data: cinemasRes } = useCinemasQuery({ page: 1, pageSize: 50, status: 'active' });

  const movies = moviesRes?.data ?? [];
  const total = moviesRes?.meta.total ?? 0;
  const totalPages = moviesRes?.meta.totalPages ?? 0;
  const cinemas = cinemasRes?.data ?? [];

  const resultLabel = hasActiveFilters
    ? `${total} phim phù hợp`
    : tab === 'now_showing'
      ? `${total} phim đang chiếu`
      : `${total} phim sắp chiếu`;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-8 sm:px-6">
      {/* Page Heading (MOVIE_LISTING_SPEC.md §2) */}
      <div className="pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-[#261305] sm:text-4xl">
          Danh sách phim
        </h1>
        <p className="mt-2 text-[15px] text-[#5C4433]">
          Khám phá những bộ phim và lựa chọn suất chiếu phù hợp.
        </p>
      </div>

      {/* Category Switcher & Result Count Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5D2BC]">
        <div role="tablist" aria-label="Phân loại danh sách phim" className="flex items-center gap-6">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'now_showing'}
            onClick={() => updateParam({ status: undefined })}
            className={cn(
              'border-b-2 pb-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
              tab === 'now_showing'
                ? 'border-[#D56301] font-bold text-[#261305]'
                : 'border-transparent font-medium text-[#5C4433] hover:text-[#261305]',
            )}
          >
            Phim đang chiếu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'coming_soon'}
            onClick={() => updateParam({ status: 'coming_soon' })}
            className={cn(
              'border-b-2 pb-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
              tab === 'coming_soon'
                ? 'border-[#D56301] font-bold text-[#261305]'
                : 'border-transparent font-medium text-[#5C4433] hover:text-[#261305]',
            )}
          >
            Phim sắp chiếu
          </button>
        </div>

        <p aria-live="polite" className="pb-3 text-sm font-semibold text-[#5C4433]">
          {isLoading ? 'Đang tải...' : resultLabel}
        </p>
      </div>

      {/* Main Discovery Workspace: Left Filter Sidebar + Right 3-Column Grid */}
      <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-start">
        {/* Left Filter Sidebar (SCRUM-43 & SCRUM-53) */}
        <aside
          aria-label="Bộ lọc tìm kiếm phim"
          className="w-full shrink-0 space-y-5 rounded-lg border border-[#E5D2BC] bg-[#FFF9F3] p-5 lg:w-[280px]"
        >
          <MovieAutocompleteInput
            id="movie-filter-search"
            value={q}
            onChange={(val) => updateParam({ q: val || undefined })}
            onSelectMovie={(item) => navigate(`/movies/${item.id}`)}
          />

          <div>
            <label htmlFor="movie-filter-cinema" className="block text-xs font-semibold text-[#261305]">
              Cụm rạp
            </label>
            <select
              id="movie-filter-cinema"
              value={cinemaId}
              onChange={(e) => updateParam({ cinemaId: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              <option value="">Tất cả rạp</option>
              {cinemas.map((cinema) => (
                <option key={cinema.id} value={cinema.id}>
                  {cinema.name} ({cinema.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-filter-date" className="block text-xs font-semibold text-[#261305]">
              Ngày chiếu
            </label>
            <input
              id="movie-filter-date"
              type="date"
              value={date}
              onChange={(e) => updateParam({ date: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            />
          </div>

          <div>
            <label htmlFor="movie-filter-format" className="block text-xs font-semibold text-[#261305]">
              Định dạng
            </label>
            <select
              id="movie-filter-format"
              value={format}
              onChange={(e) => updateParam({ format: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              {FORMAT_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-filter-time" className="block text-xs font-semibold text-[#261305]">
              Khung giờ chiếu
            </label>
            <select
              id="movie-filter-time"
              value={timeSlotKey}
              onChange={(e) => updateParam({ timeSlot: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              {TIME_SLOTS.map((slot) => (
                <option key={slot.key || 'all'} value={slot.key}>
                  {slot.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-filter-genre" className="block text-xs font-semibold text-[#261305]">
              Thể loại
            </label>
            <select
              id="movie-filter-genre"
              value={genre}
              onChange={(e) => updateParam({ genre: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              <option value="">Tất cả thể loại</option>
              {GENRE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-filter-age" className="block text-xs font-semibold text-[#261305]">
              Phân loại độ tuổi
            </label>
            <select
              id="movie-filter-age"
              value={ageRating}
              onChange={(e) => updateParam({ ageRating: e.target.value || undefined })}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              <option value="">Tất cả</option>
              {AGE_RATINGS.map((rating) => (
                <option key={rating} value={rating}>
                  {rating}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-filter-sort" className="block text-xs font-semibold text-[#261305]">
              Sắp xếp
            </label>
            <select
              id="movie-filter-sort"
              value={sortKey}
              onChange={(e) =>
                updateParam({ sort: e.target.value === 'default' ? undefined : e.target.value })
              }
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            disabled={!hasActiveFilters}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[#D7C4B0] text-sm font-semibold text-[#9A4600] transition-colors hover:bg-[#F2DFCA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Xóa bộ lọc</span>
          </button>
        </aside>

        {/* Right Results Area (3-column desktop grid) */}
        <section aria-label="Kết quả danh sách phim" className="min-w-0 flex-1">
          {isLoading ? (
            <div
              role="status"
              aria-label="Đang tải danh sách phim"
              className="grid grid-cols-2 gap-5 md:grid-cols-3"
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex flex-col">
                  <div className="aspect-[2/3] w-full rounded-lg bg-[#F2DFCA]" />
                  <div className="mt-3 h-5 w-4/5 rounded bg-[#F2DFCA]" />
                  <div className="mt-2 h-4 w-3/5 rounded bg-[#F2DFCA]" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/45 p-8 text-center"
            >
              <p className="text-base font-semibold text-[#261305]">
                Không thể tải danh sách phim. Vui lòng thử lại.
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-4 inline-flex h-11 items-center rounded-lg bg-[#B85200] px-5 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-2"
              >
                Thử lại
              </button>
            </div>
          ) : movies.length === 0 ? (
            <div className="rounded-lg border border-[#E5D2BC] bg-[#F2DFCA]/35 p-10 text-center">
              <p className="text-base font-semibold text-[#261305]">
                Không tìm thấy phim phù hợp với bộ lọc hiện tại.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-4 inline-flex h-10 items-center rounded-lg border border-[#261305]/30 px-4 text-sm font-semibold text-[#9A4600] hover:bg-[#F2DFCA]"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 items-stretch gap-5 md:grid-cols-3">
                {movies.map((movie) => (
                  <MovieCard key={movie.id} movie={movie} />
                ))}
              </div>

              {totalPages > 1 && (
                <nav
                  aria-label="Phân trang danh sách phim"
                  className="mt-10 flex items-center justify-center gap-2"
                >
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParam({ page: String(page - 1) }, false)}
                    className="inline-flex h-10 items-center rounded-lg border border-[#D7C4B0] px-3.5 text-sm font-medium text-[#261305] hover:bg-[#F2DFCA] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Trang trước
                  </button>
                  <span className="px-3 text-sm font-medium text-[#5C4433]">
                    Trang {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => updateParam({ page: String(page + 1) }, false)}
                    className="inline-flex h-10 items-center rounded-lg border border-[#D7C4B0] px-3.5 text-sm font-medium text-[#261305] hover:bg-[#F2DFCA] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
