import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageContainer } from '@/components/common/PageContainer';
import { ErrorState } from '@/components/feedback/ErrorState';
import { fetchMovies, type MovieDto } from '@/features/movies/api/moviesApi';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import type { ShowtimeDto } from '@/features/showtimes/types';
import { formatShowtimeDate, formatShowtimeTime } from '@/features/showtimes/utils/formatters';

function formatReleaseDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
}

function getVietnamDateKey(isoUtc: string): string {
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
}

function SectionSlantedHeading({ title, viewAllTo }: { title: string; viewAllTo: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 className="inline-block -skew-x-12 bg-[#B85200] px-4 py-1.5 shadow-xs">
        <span className="block skew-x-12 text-base font-bold tracking-tight text-[#FFF9F3] sm:text-lg">
          {title}
        </span>
      </h2>
      <Link
        to={viewAllTo}
        className="text-xs font-semibold text-[#9A4600] transition-colors hover:text-[#261305] hover:underline sm:text-sm"
      >
        Xem tất cả →
      </Link>
    </div>
  );
}

function MoviePosterCard({
  movie,
  actionLabel,
  showReleaseDate = false,
}: {
  movie: MovieDto;
  actionLabel: string;
  showReleaseDate?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const releaseLabel = showReleaseDate ? formatReleaseDate(movie.releaseDate) : null;
  const formatsLabel = movie.formats?.length ? movie.formats.slice(0, 2).join('/') : '2D';

  return (
    <article className="group flex flex-col">
      <Link
        to={`/movies/${movie.id}`}
        className="block aspect-[2/3] w-full overflow-hidden rounded-lg border border-[#D7C4B0] bg-[#F2DFCA] transition-transform duration-200 group-hover:-translate-y-0.5"
      >
        {movie.posterUrl && !imgError ? (
          <img
            src={movie.posterUrl}
            alt={movie.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center px-3 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C4433]">
              MOVIE POSTER — 2:3
            </span>
            <span className="mt-1 line-clamp-2 text-xs font-bold text-[#261305]">{movie.title}</span>
          </div>
        )}
      </Link>

      <h3 className="mt-2.5 line-clamp-2 text-sm font-bold leading-snug text-[#261305]">
        <Link to={`/movies/${movie.id}`} className="hover:text-[#9A4600]">
          {movie.title}
        </Link>
      </h3>

      <p className="mt-1 text-xs text-[#5C4433]">
        {movie.ageRating} • {movie.durationMin} phút
        {releaseLabel ? ` • Khởi chiếu ${releaseLabel}` : ` • ${formatsLabel}`}
      </p>

      <Link
        to={`/movies/${movie.id}`}
        className="mt-2 inline-flex items-center text-xs font-semibold text-[#9A4600] transition-colors hover:text-[#261305] hover:underline"
      >
        {actionLabel}
      </Link>
    </article>
  );
}

export function HomePage() {
  const navigate = useNavigate();

  const [nowShowing, setNowShowing] = useState<MovieDto[]>([]);
  const [comingSoon, setComingSoon] = useState<MovieDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  // Quick Booking Bar state
  const [quickMovieId, setQuickMovieId] = useState('');
  const [quickShowtimes, setQuickShowtimes] = useState<ShowtimeDto[]>([]);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickCinemaId, setQuickCinemaId] = useState('');
  const [quickDate, setQuickDate] = useState('');
  const [quickShowtimeId, setQuickShowtimeId] = useState('');

  const loadHomeData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [nowRes, soonRes] = await Promise.all([
        fetchMovies({
          status: 'now_showing',
          sortBy: 'releaseDate',
          sortOrder: 'desc',
          page: 1,
          pageSize: 12,
        }),
        fetchMovies({
          status: 'coming_soon',
          sortBy: 'releaseDate',
          sortOrder: 'asc',
          page: 1,
          pageSize: 6,
        }),
      ]);
      setNowShowing(nowRes.data ?? []);
      setComingSoon(soonRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu trang chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHomeData();
  }, []);

  // Load real upcoming on_sale showtimes when quick-booking movie changes
  useEffect(() => {
    if (!quickMovieId) {
      setQuickShowtimes([]);
      setQuickCinemaId('');
      setQuickDate('');
      setQuickShowtimeId('');
      return;
    }

    let active = true;
    setQuickLoading(true);
    setQuickCinemaId('');
    setQuickDate('');
    setQuickShowtimeId('');

    showtimesApi
      .listShowtimes({
        movieId: quickMovieId,
        state: 'on_sale',
        page: 1,
        pageSize: 100,
      })
      .then((res) => {
        if (!active) return;
        const nowIso = new Date().toISOString();
        const upcoming = (res.data ?? []).filter((s) => s.startsAt > nowIso);
        setQuickShowtimes(upcoming);
      })
      .catch(() => {
        if (!active) return;
        setQuickShowtimes([]);
      })
      .finally(() => {
        if (active) setQuickLoading(false);
      });

    return () => {
      active = false;
    };
  }, [quickMovieId]);

  const featuredMovie = useMemo(
    () => nowShowing.find((m) => m.isHot) ?? nowShowing[0] ?? null,
    [nowShowing],
  );

  const quickCinemas = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of quickShowtimes) {
      if (!map.has(s.cinemaId)) {
        map.set(s.cinemaId, s.cinemaName ?? s.cinemaId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [quickShowtimes]);

  const quickDates = useMemo(() => {
    if (!quickCinemaId) return [];
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string }> = [];
    for (const s of quickShowtimes) {
      if (s.cinemaId !== quickCinemaId) continue;
      const key = getVietnamDateKey(s.startsAt);
      if (key && !seen.has(key)) {
        seen.add(key);
        list.push({ value: key, label: formatShowtimeDate(s.startsAt) });
      }
    }
    return list;
  }, [quickShowtimes, quickCinemaId]);

  const quickTimeSlots = useMemo(() => {
    if (!quickCinemaId || !quickDate) return [];
    return quickShowtimes.filter(
      (s) => s.cinemaId === quickCinemaId && getVietnamDateKey(s.startsAt) === quickDate,
    );
  }, [quickShowtimes, quickCinemaId, quickDate]);

  const quickHintText = useMemo(() => {
    if (!quickMovieId) return 'Chọn phim để bắt đầu đặt vé.';
    if (quickLoading) return 'Đang tải lịch chiếu thực tế...';
    if (quickShowtimes.length === 0) return 'Phim này hiện chưa có suất chiếu đang mở bán.';
    if (!quickCinemaId) return 'Chọn rạp để xem các ngày chiếu khả dụng.';
    if (!quickDate) return 'Chọn ngày chiếu phù hợp.';
    if (!quickShowtimeId) return 'Chọn khung giờ chiếu để tiến hành chọn ghế.';
    return 'Nhấn "Chọn ghế" để mở sơ đồ ghế trực tiếp.';
  }, [quickMovieId, quickLoading, quickShowtimes.length, quickCinemaId, quickDate, quickShowtimeId]);

  const heroImageUrl = featuredMovie?.backdropUrl || featuredMovie?.posterUrl || null;
  const heroRelease = featuredMovie ? formatReleaseDate(featuredMovie.releaseDate) : null;

  return (
    <PageContainer className="py-6 sm:py-8">
      {/* 1. Hero Spotlight ("PHIM NỔI BẬT") */}
      {loading ? (
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="h-4 w-24 animate-pulse rounded bg-[#F2DFCA]" />
            <div className="h-10 w-3/4 animate-pulse rounded bg-[#F2DFCA]" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-[#F2DFCA]" />
            <div className="h-16 w-full animate-pulse rounded bg-[#F2DFCA]" />
          </div>
          <div className="aspect-[16/9] w-full animate-pulse rounded-xl bg-[#F2DFCA] lg:col-span-7" />
        </section>
      ) : error ? (
        <ErrorState
          title="Không thể tải trang chủ"
          message={error}
          onRetry={() => void loadHomeData()}
        />
      ) : (
        <>
          {featuredMovie && (
            <section
              aria-label="Phim nổi bật"
              className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12"
            >
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9A4600]">
                  PHIM NỔI BẬT
                </p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#261305] sm:text-4xl">
                  {featuredMovie.title}
                </h1>
                <p className="mt-2.5 text-sm text-[#5C4433]">
                  {featuredMovie.ageRating} • {featuredMovie.durationMin} phút •{' '}
                  {featuredMovie.formats?.join(', ') ?? '2D'}
                  {heroRelease ? ` • Khởi chiếu ${heroRelease}` : ''}
                </p>
                {featuredMovie.synopsis && (
                  <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#5C4433]">
                    {featuredMovie.synopsis}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <Link
                    to={`/showtimes?movieId=${encodeURIComponent(featuredMovie.id)}`}
                    className="inline-flex items-center justify-center rounded-lg bg-[#B85200] px-5 py-2.5 text-sm font-semibold text-[#FFF9F3] transition-colors hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]"
                  >
                    Chọn suất chiếu
                  </Link>
                  <Link
                    to={`/movies/${featuredMovie.id}`}
                    className="inline-flex items-center text-sm font-semibold text-[#261305] transition-colors hover:text-[#9A4600] hover:underline"
                  >
                    Xem chi tiết →
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="aspect-[16/9] w-full overflow-hidden rounded-xl border border-[#D7C4B0] bg-[#F2DFCA]">
                  {heroImageUrl && !heroImgError ? (
                    <img
                      src={heroImageUrl}
                      alt={featuredMovie.title}
                      onError={() => setHeroImgError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#5C4433]">
                        HERO BACKDROP — WIDE HORIZONTAL FRAME
                      </span>
                      <span className="mt-1 text-base font-bold text-[#261305]">
                        {featuredMovie.title}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 2. Quick Booking Bar (Espresso band) */}
          <section
            aria-label="Đặt vé nhanh"
            className="mt-8 rounded-xl bg-[#261305] p-5 text-[#FFF9F3] shadow-sm"
          >
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="lg:col-span-3">
                <label htmlFor="quick-movie" className="mb-1.5 block text-xs font-medium text-[#F2DFCA]">
                  Phim
                </label>
                <select
                  id="quick-movie"
                  value={quickMovieId}
                  onChange={(e) => setQuickMovieId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#4A2B13] bg-[#371E0B] px-3 text-sm text-[#FFF9F3] focus:border-[#F4B057] focus:outline-none"
                >
                  <option value="">Chọn phim</option>
                  {nowShowing.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label htmlFor="quick-cinema" className="mb-1.5 block text-xs font-medium text-[#F2DFCA]">
                  Rạp
                </label>
                <select
                  id="quick-cinema"
                  disabled={!quickMovieId || quickLoading || quickCinemas.length === 0}
                  value={quickCinemaId}
                  onChange={(e) => {
                    setQuickCinemaId(e.target.value);
                    setQuickDate('');
                    setQuickShowtimeId('');
                  }}
                  className="h-10 w-full rounded-lg border border-[#4A2B13] bg-[#371E0B] px-3 text-sm text-[#FFF9F3] focus:border-[#F4B057] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <option value="">Chọn rạp</option>
                  {quickCinemas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="quick-date" className="mb-1.5 block text-xs font-medium text-[#F2DFCA]">
                  Ngày
                </label>
                <select
                  id="quick-date"
                  disabled={!quickCinemaId || quickDates.length === 0}
                  value={quickDate}
                  onChange={(e) => {
                    setQuickDate(e.target.value);
                    setQuickShowtimeId('');
                  }}
                  className="h-10 w-full rounded-lg border border-[#4A2B13] bg-[#371E0B] px-3 text-sm text-[#FFF9F3] focus:border-[#F4B057] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <option value="">Chọn ngày</option>
                  {quickDates.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="quick-showtime"
                  className="mb-1.5 block text-xs font-medium text-[#F2DFCA]"
                >
                  Suất chiếu
                </label>
                <select
                  id="quick-showtime"
                  disabled={!quickDate || quickTimeSlots.length === 0}
                  value={quickShowtimeId}
                  onChange={(e) => setQuickShowtimeId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#4A2B13] bg-[#371E0B] px-3 text-sm text-[#FFF9F3] focus:border-[#F4B057] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <option value="">Chọn suất chiếu</option>
                  {quickTimeSlots.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.isSoldOut}>
                      {formatShowtimeTime(s.startsAt)} • {s.format}
                      {s.isSoldOut ? ' (Hết vé)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <button
                  type="button"
                  disabled={!quickShowtimeId}
                  onClick={() => {
                    if (quickShowtimeId) {
                      navigate(`/booking/seats/${quickShowtimeId}`);
                    }
                  }}
                  className="h-10 w-full rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] transition-colors hover:bg-[#9A4600] disabled:cursor-not-allowed disabled:bg-[#5C4433] disabled:opacity-65"
                >
                  Chọn ghế
                </button>
              </div>
            </div>

            <p className="mt-2.5 text-xs text-[#F2DFCA]/80">{quickHintText}</p>
          </section>

          {/* 3. Phim đang chiếu (6-column grid) */}
          <section aria-label="Phim đang chiếu" className="mt-10 space-y-5">
            <SectionSlantedHeading title="Phim đang chiếu" viewAllTo="/movies?status=now_showing" />
            {nowShowing.length === 0 ? (
              <p className="rounded-lg border border-[#D7C4B0] bg-white/70 px-4 py-8 text-center text-sm text-[#5C4433]">
                Hiện chưa có phim đang chiếu.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
                {nowShowing.slice(0, 6).map((movie) => (
                  <MoviePosterCard
                    key={movie.id}
                    movie={movie}
                    actionLabel="Xem suất chiếu →"
                  />
                ))}
              </div>
            )}
          </section>

          {/* 4. Phim sắp chiếu (6-column grid) */}
          <section aria-label="Phim sắp chiếu" className="mt-12 space-y-5 pb-4">
            <SectionSlantedHeading title="Phim sắp chiếu" viewAllTo="/movies?status=coming_soon" />
            {comingSoon.length === 0 ? (
              <p className="rounded-lg border border-[#D7C4B0] bg-white/70 px-4 py-8 text-center text-sm text-[#5C4433]">
                Hiện chưa có phim sắp chiếu.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
                {comingSoon.slice(0, 6).map((movie) => (
                  <MoviePosterCard
                    key={movie.id}
                    movie={movie}
                    actionLabel="Xem chi tiết →"
                    showReleaseDate
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </PageContainer>
  );
}

export default HomePage;
