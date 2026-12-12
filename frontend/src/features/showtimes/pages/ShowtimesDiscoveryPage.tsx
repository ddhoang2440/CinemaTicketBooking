import { CalendarDays, Film, MapPin, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/common/PageContainer';
import { ErrorState } from '@/components/feedback/ErrorState';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import { ShowtimePill } from '@/features/showtimes/components/ShowtimePill';
import {
  SHOWTIME_FORMATS,
  type CinemaOption,
  type MovieOption,
  type ShowtimeDto,
  type ShowtimeFormat,
} from '@/features/showtimes/types';
import {
  formatShowtimeDate,
  formatShowtimeTime,
  generateUpcomingDates,
} from '@/features/showtimes/utils/formatters';
import { cn } from '@/lib/utils/cn';

export function ShowtimesDiscoveryPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const dateOptions = useMemo(() => generateUpcomingDates(7), []);
  const defaultDate = dateOptions[0]?.dateKey ?? '';

  const [selectedMovieId, setSelectedMovieId] = useState(
    () => searchParams.get('movieId') ?? '',
  );
  const [selectedCinemaId, setSelectedCinemaId] = useState(
    () => searchParams.get('cinemaId') ?? '',
  );
  const [selectedDate, setSelectedDate] = useState(
    () => searchParams.get('date') ?? defaultDate,
  );
  const [selectedFormat, setSelectedFormat] = useState<ShowtimeFormat | ''>(
    () => (searchParams.get('format') as ShowtimeFormat) ?? '',
  );

  const [movies, setMovies] = useState<MovieOption[]>([]);
  const [cinemas, setCinemas] = useState<CinemaOption[]>([]);
  const [showtimes, setShowtimes] = useState<ShowtimeDto[]>([]);
  const [selectedShowtime, setSelectedShowtime] = useState<ShowtimeDto | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([showtimesApi.listMovies(), showtimesApi.listCinemas()])
      .then(([moviesRes, cinemasRes]) => {
        if (!active) return;
        setMovies(moviesRes.data);
        setCinemas(cinemasRes.data);
      })
      .catch(() => {
        // Non-fatal: showtimes can still load even if filter options fail
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchShowtimes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await showtimesApi.listShowtimes({
        movieId: selectedMovieId || undefined,
        cinemaId: selectedCinemaId || undefined,
        date: selectedDate || undefined,
        format: selectedFormat || undefined,
        pageSize: 100,
      });
      setShowtimes(response.data);
      setSelectedShowtime((prev) =>
        prev ? (response.data.find((s) => s.id === prev.id) ?? null) : null,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải danh sách suất chiếu. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedMovieId, selectedCinemaId, selectedDate, selectedFormat]);

  useEffect(() => {
    void fetchShowtimes();
  }, [fetchShowtimes]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (selectedMovieId) nextParams.set('movieId', selectedMovieId);
    if (selectedCinemaId) nextParams.set('cinemaId', selectedCinemaId);
    if (selectedDate) nextParams.set('date', selectedDate);
    if (selectedFormat) nextParams.set('format', selectedFormat);
    setSearchParams(nextParams, { replace: true });
  }, [selectedMovieId, selectedCinemaId, selectedDate, selectedFormat, setSearchParams]);

  const groupedByCinema = useMemo(() => {
    const map = new Map<string, { cinemaName: string; items: ShowtimeDto[] }>();
    for (const st of showtimes) {
      const key = st.cinemaId;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(st);
      } else {
        map.set(key, {
          cinemaName: st.cinemaName ?? 'Rạp chiếu CINEMAHUB',
          items: [st],
        });
      }
    }
    return Array.from(map.entries()).map(([cinemaId, group]) => ({
      cinemaId,
      cinemaName: group.cinemaName,
      items: group.items.sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    }));
  }, [showtimes]);

  const resetFilters = () => {
    setSelectedMovieId('');
    setSelectedCinemaId('');
    setSelectedDate(defaultDate);
    setSelectedFormat('');
    setSelectedShowtime(null);
  };

  return (
    <PageContainer className="pb-28">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-[#261305]">Lịch chiếu phim</h1>
        <p className="mt-1 text-sm text-[#5C4433]">
          Chọn phim, rạp và ngày chiếu theo múi giờ Việt Nam (<code>Asia/Ho_Chi_Minh</code>).
        </p>
      </header>

      {/* Filter Bar */}
      <section
        aria-label="Bộ lọc suất chiếu"
        className="rounded-xl border border-[#D7C4B0] bg-[#F2DFCA]/45 p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="filter-movie"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#261305]"
            >
              <Film className="h-3.5 w-3.5 text-[#9A4600]" aria-hidden="true" />
              <span>Phim</span>
            </label>
            <select
              id="filter-movie"
              value={selectedMovieId}
              onChange={(e) => {
                setSelectedMovieId(e.target.value);
                setSelectedShowtime(null);
              }}
              className="h-11 w-full rounded-lg border border-[#8B7265] bg-white px-3 text-sm text-[#261305] focus:border-[#B85200] focus:outline-none focus:ring-2 focus:ring-[#B85200]/30"
            >
              <option value="">Tất cả phim</option>
              {movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-cinema"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#261305]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#9A4600]" aria-hidden="true" />
              <span>Rạp chiếu</span>
            </label>
            <select
              id="filter-cinema"
              value={selectedCinemaId}
              onChange={(e) => {
                setSelectedCinemaId(e.target.value);
                setSelectedShowtime(null);
              }}
              className="h-11 w-full rounded-lg border border-[#8B7265] bg-white px-3 text-sm text-[#261305] focus:border-[#B85200] focus:outline-none focus:ring-2 focus:ring-[#B85200]/30"
            >
              <option value="">Tất cả rạp</option>
              {cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-format"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#261305]"
            >
              Định dạng
            </label>
            <select
              id="filter-format"
              value={selectedFormat}
              onChange={(e) => {
                setSelectedFormat(e.target.value as ShowtimeFormat | '');
                setSelectedShowtime(null);
              }}
              className="h-11 w-full rounded-lg border border-[#8B7265] bg-white px-3 text-sm text-[#261305] focus:border-[#B85200] focus:outline-none focus:ring-2 focus:ring-[#B85200]/30"
            >
              <option value="">Tất cả định dạng</option>
              {SHOWTIME_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dynamic Date Selector */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#261305]">
            <CalendarDays className="h-3.5 w-3.5 text-[#9A4600]" aria-hidden="true" />
            <span>Ngày chiếu</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Chọn ngày chiếu">
            {dateOptions.map((opt) => {
              const active = selectedDate === opt.dateKey;
              return (
                <button
                  key={opt.dateKey}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedDate(opt.dateKey);
                    setSelectedShowtime(null);
                  }}
                  className={cn(
                    'flex min-w-[92px] shrink-0 flex-col items-center rounded-lg border px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
                    active
                      ? 'border-[#261305] bg-[#261305] font-semibold text-[#FFF9F3]'
                      : 'border-[#D7C4B0] bg-white text-[#261305] hover:border-[#B85200]',
                  )}
                >
                  <span className="capitalize">{opt.weekdayLabel}</span>
                  <span className="mt-0.5 text-sm font-bold">{opt.shortDateLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Results Area */}
      <section aria-label="Danh sách suất chiếu" className="mt-8 space-y-5">
        {loading ? (
          <div aria-busy="true" aria-label="Đang tải suất chiếu" className="space-y-4">
            {[1, 2].map((idx) => (
              <div
                key={idx}
                className="h-36 rounded-xl border border-[#E5D2BC] bg-[#F2DFCA]/60 p-5"
              />
            ))}
          </div>
        ) : error ? (
          <ErrorState
            title="Không thể tải suất chiếu"
            message={error}
            onRetry={() => {
              void fetchShowtimes();
            }}
          />
        ) : groupedByCinema.length === 0 ? (
          <div className="rounded-xl border border-[#D7C4B0] bg-[#FFF9F3] p-8 text-center">
            <p className="text-base font-semibold text-[#261305]">
              Không có suất chiếu phù hợp cho bộ lọc đã chọn.
            </p>
            <p className="mt-1 text-sm text-[#5C4433]">
              Thử chọn ngày khác hoặc đặt lại bộ lọc để xem thêm suất chiếu.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#261305]/30 px-4 text-sm font-medium text-[#261305] hover:bg-[#F2DFCA]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Đặt lại bộ lọc</span>
            </button>
          </div>
        ) : (
          groupedByCinema.map((group) => (
            <article
              key={group.cinemaId}
              className="rounded-xl border border-[#D7C4B0] bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5D2BC] pb-3">
                <h2 className="text-lg font-bold text-[#261305]">{group.cinemaName}</h2>
                <span className="text-xs font-medium text-[#5C4433]">
                  {group.items.length} suất chiếu
                </span>
              </div>

              <div className="mt-4 space-y-4">
                {/* Group by Movie inside Cinema when multiple movies match */}
                {Object.entries(
                  group.items.reduce<Record<string, ShowtimeDto[]>>((acc, item) => {
                    const key = item.movieTitle ?? item.movieId;
                    (acc[key] ??= []).push(item);
                    return acc;
                  }, {}),
                ).map(([movieTitle, movieShowtimes]) => (
                  <div key={movieTitle}>
                    <h3 className="mb-2.5 text-sm font-semibold text-[#9A4600]">{movieTitle}</h3>
                    <div className="flex flex-wrap gap-3">
                      {movieShowtimes.map((st) => (
                        <ShowtimePill
                          key={st.id}
                          showtime={st}
                          selected={selectedShowtime?.id === st.id}
                          onSelect={setSelectedShowtime}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))
        )}
      </section>

      {/* Bottom Espresso Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
        <div className="mx-auto flex max-w-[1280px] flex-col items-stretch justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-6">
          {selectedShowtime ? (
            <div className="min-w-0 text-sm">
              <p className="truncate font-semibold text-[#FFF9F3]">
                {selectedShowtime.movieTitle ?? 'Phim đã chọn'} •{' '}
                {selectedShowtime.cinemaName ?? 'CINEMAHUB'}
              </p>
              <p className="text-xs text-[#F4B057]">
                {formatShowtimeDate(selectedShowtime.startsAt)} •{' '}
                {formatShowtimeTime(selectedShowtime.startsAt)} • {selectedShowtime.format}
                {selectedShowtime.auditoriumName ? ` • ${selectedShowtime.auditoriumName}` : ''}
              </p>
            </div>
          ) : (
            <p className="text-sm text-[#FFF9F3]/80">
              Chọn một suất chiếu đang mở bán để tiếp tục chọn ghế.
            </p>
          )}

          <button
            type="button"
            disabled={!selectedShowtime}
            aria-disabled={!selectedShowtime}
            onClick={() => {
              if (selectedShowtime) {
                navigate(`/booking/seats/${selectedShowtime.id}`);
              }
            }}
            className={cn(
              'inline-flex h-11 shrink-0 items-center justify-center rounded-lg px-6 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]',
              selectedShowtime
                ? 'bg-[#B85200] text-[#FFF9F3] hover:bg-[#9A4600]'
                : 'cursor-not-allowed bg-[#4A2B13] text-[#FFF9F3]/50',
            )}
          >
            Chọn ghế
          </button>
        </div>
      </div>
    </PageContainer>
  );
}

