import { CalendarDays, Clock3, ExternalLink, Film, MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCinemasQuery } from '@/features/cinemas/api/cinemasApi';
import {
  useMovieDetailQuery,
  useMovieShowtimesQuery,
  type ShowtimeSummaryDto,
} from '@/features/movies/api/moviesApi';
import { formatViDate } from '@/features/movies/utils/format';
import { cn } from '@/lib/utils/cn';

const WEEKDAY_VI = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'] as const;

interface DateOption {
  isoDate: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  weekday: string;
  shortDate: string; // DD/MM
}

function generateUpcomingVietnamDates(days = 7): DateOption[] {
  const now = new Date();
  const vnNowMs = now.getTime() + 7 * 60 * 60 * 1000;
  const result: DateOption[] = [];

  for (let i = 0; i < days; i += 1) {
    const d = new Date(vnNowMs + i * 24 * 60 * 60 * 1000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const weekday = WEEKDAY_VI[d.getUTCDay()] ?? '';
    result.push({
      isoDate: `${yyyy}-${mm}-${dd}`,
      weekday,
      shortDate: `${dd}/${mm}`,
    });
  }

  return result;
}

function formatVietnamTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return '--:--';
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mm = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function MovieDetailPage() {
  const { movieId } = useParams<{ movieId: string }>();
  const navigate = useNavigate();

  const dateOptions = useMemo(() => generateUpcomingVietnamDates(7), []);
  const [selectedCinemaId, setSelectedCinemaId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]!.isoDate);
  const [selectedShowtime, setSelectedShowtime] = useState<ShowtimeSummaryDto | null>(null);
  const [imgError, setImgError] = useState(false);

  const {
    data: movie,
    isLoading: movieLoading,
    isError: movieError,
    refetch: refetchMovie,
  } = useMovieDetailQuery(movieId);

  const { data: cinemasRes } = useCinemasQuery({ page: 1, pageSize: 50, status: 'active' });
  const cinemas = useMemo(() => cinemasRes?.data ?? [], [cinemasRes?.data]);

  const {
    data: showtimes = [],
    isLoading: showtimesLoading,
  } = useMovieShowtimesQuery(movieId, selectedCinemaId || undefined, selectedDate);

  const cinemaById = useMemo(() => {
    const map = new Map<string, (typeof cinemas)[number]>();
    for (const c of cinemas) {
      map.set(c.id, c);
    }
    return map;
  }, [cinemas]);

  const groupedShowtimes = useMemo(() => {
    const groups = new Map<string, ShowtimeSummaryDto[]>();
    for (const st of showtimes) {
      const key = st.cinemaId ?? 'unknown';
      const list = groups.get(key) ?? [];
      list.push(st);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [showtimes]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedShowtime(null);
  };

  const handleCinemaChange = (nextCinemaId: string) => {
    setSelectedCinemaId(nextCinemaId);
    setSelectedShowtime(null);
  };

  if (movieLoading) {
    return (
      <div className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6" role="status">
        <div className="flex flex-col gap-8 md:flex-row">
          <div className="aspect-[2/3] w-full max-w-[280px] rounded-lg bg-[#F2DFCA]" />
          <div className="flex-1 space-y-4">
            <div className="h-9 w-2/3 rounded bg-[#F2DFCA]" />
            <div className="h-5 w-1/3 rounded bg-[#F2DFCA]" />
            <div className="h-24 w-full rounded bg-[#F2DFCA]" />
          </div>
        </div>
      </div>
    );
  }

  if (movieError || !movie) {
    return (
      <div className="mx-auto w-full max-w-[1280px] px-4 py-12 sm:px-6">
        <div
          role="alert"
          className="rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/45 p-8 text-center"
        >
          <h1 className="text-xl font-bold text-[#261305]">
            Không thể tải thông tin phim hoặc suất chiếu.
          </h1>
          <p className="mt-2 text-sm text-[#5C4433]">Vui lòng thử lại hoặc quay về danh sách phim.</p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => void refetchMovie()}
              className="inline-flex h-11 items-center rounded-lg bg-[#B85200] px-5 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
            >
              Thử lại
            </button>
            <Link
              to="/movies"
              className="inline-flex h-11 items-center rounded-lg border border-[#261305]/30 px-5 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]"
            >
              Quay về danh sách phim
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const releaseLabel = formatViDate(movie.releaseDate);
  const selectedCinemaName = selectedShowtime?.cinemaId
    ? cinemaById.get(selectedShowtime.cinemaId)?.name
    : undefined;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-6 sm:px-6">
      {/* Breadcrumb (MOVIE_DETAIL_SPEC.md §2) */}
      <nav aria-label="Điều hướng phân cấp" className="text-sm text-[#5C4433]">
        <Link to="/movies" className="font-medium hover:text-[#9A4600] hover:underline">
          Phim
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span aria-current="page" className="font-semibold text-[#261305]">
          {movie.title}
        </span>
      </nav>

      {/* Movie Information Section */}
      <section className="flex flex-col gap-8 pb-10 pt-6 md:flex-row">
        <div className="w-full max-w-[280px] shrink-0 overflow-hidden rounded-lg border border-[#E5D2BC] bg-[#F2DFCA]">
          <div className="aspect-[2/3] w-full">
            {movie.posterUrl && !imgError ? (
              <img
                src={movie.posterUrl}
                alt={`Áp phích phim ${movie.title}`}
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#5C4433]">
                  Áp phích 2:3
                </span>
                <span className="mt-2 text-base font-semibold text-[#261305]">{movie.title}</span>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold leading-tight text-[#261305] sm:text-4xl">
            {movie.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#5C4433]">
            <span className="inline-flex items-center rounded border border-[#B85200]/50 bg-[#F2DFCA] px-2 py-0.5 text-xs font-bold text-[#261305]">
              {movie.ageRating}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              {movie.durationMin} phút
            </span>
            {releaseLabel && (
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Khởi chiếu: {releaseLabel}
              </span>
            )}
          </div>

          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-[#261305]">
            {movie.synopsis ?? 'Nội dung tóm tắt phim đang được cập nhật từ hệ thống.'}
          </p>

          {(movie.genre || movie.director || movie.cast || (movie.formats && movie.formats.length > 0)) && (
            <dl className="mt-4 space-y-1.5 text-sm text-[#5C4433]">
              {movie.formats && movie.formats.length > 0 && (
                <div>
                  <dt className="inline font-semibold text-[#261305]">Định dạng: </dt>
                  <dd className="inline">{movie.formats.join(', ')}</dd>
                </div>
              )}
              {movie.genre && (
                <div>
                  <dt className="inline font-semibold text-[#261305]">Thể loại: </dt>
                  <dd className="inline">{movie.genre}</dd>
                </div>
              )}
              {movie.director && (
                <div>
                  <dt className="inline font-semibold text-[#261305]">Đạo diễn: </dt>
                  <dd className="inline">{movie.director}</dd>
                </div>
              )}
              {movie.cast && (
                <div>
                  <dt className="inline font-semibold text-[#261305]">Diễn viên: </dt>
                  <dd className="inline">{movie.cast}</dd>
                </div>
              )}
            </dl>
          )}

          <div className="mt-6">
            {movie.trailerUrl ? (
              <a
                href={movie.trailerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#261305]/30 bg-white px-4 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Xem trailer</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="inline-flex h-11 cursor-not-allowed items-center gap-2 rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/50 px-4 text-sm font-medium text-[#5C4433]"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Xem trailer (Đang cập nhật)</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Showtime Discovery Section */}
      <section aria-labelledby="showtimes-heading" className="border-t border-[#E5D2BC] pt-8">
        <h2 id="showtimes-heading" className="text-2xl font-bold text-[#261305]">
          Lịch chiếu
        </h2>

        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="w-full md:w-72">
            <label htmlFor="detail-cinema-select" className="block text-xs font-semibold text-[#261305]">
              Chọn rạp chiếu
            </label>
            <select
              id="detail-cinema-select"
              value={selectedCinemaId}
              onChange={(e) => handleCinemaChange(e.target.value)}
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

          <div role="group" aria-label="Chọn ngày chiếu" className="flex gap-2 overflow-x-auto pb-1">
            {dateOptions.map((opt) => {
              const active = opt.isoDate === selectedDate;
              return (
                <button
                  key={opt.isoDate}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleDateChange(opt.isoDate)}
                  className={cn(
                    'flex min-w-[78px] shrink-0 flex-col items-center rounded-lg border px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
                    active
                      ? 'border-[#261305] bg-[#261305] font-bold text-[#FFF9F3]'
                      : 'border-[#D7C4B0] bg-white font-medium text-[#261305] hover:bg-[#F2DFCA]',
                  )}
                >
                  <span>{opt.weekday}</span>
                  <span className="mt-0.5 tabular-nums">{opt.shortDate}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Showtimes List grouped by Cinema */}
        <div className="mt-6 space-y-4">
          {showtimesLoading ? (
            <div role="status" className="space-y-3">
              <div className="h-28 rounded-lg bg-[#F2DFCA]" />
              <div className="h-28 rounded-lg bg-[#F2DFCA]" />
            </div>
          ) : groupedShowtimes.length === 0 ? (
            <div className="rounded-lg border border-[#E5D2BC] bg-[#F2DFCA]/35 p-8 text-center">
              <p className="text-sm font-medium text-[#261305]">
                Không có suất chiếu phù hợp cho rạp/ngày đã chọn.
              </p>
              {selectedCinemaId && (
                <button
                  type="button"
                  onClick={() => handleCinemaChange('')}
                  className="mt-3 text-sm font-semibold text-[#9A4600] hover:underline"
                >
                  Xem tất cả rạp
                </button>
              )}
            </div>
          ) : (
            groupedShowtimes.map(([cId, list]) => {
              const cinema = cinemaById.get(cId);
              const cinemaName = cinema?.name ?? 'Cụm rạp CINEMAHUB';
              const addressText = cinema ? `${cinema.address}, ${cinema.city}` : 'Địa chỉ đang cập nhật từ hệ thống';
              const hasCoords =
                typeof cinema?.latitude === 'number' && typeof cinema?.longitude === 'number';
              const mapsQuery = hasCoords
                ? `${cinema!.latitude},${cinema!.longitude}`
                : `${cinemaName} ${cinema?.address ?? ''}`.trim();
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                mapsQuery,
              )}`;

              return (
                <div
                  key={cId}
                  className="rounded-lg border border-[#E5D2BC] bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5D2BC] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#261305]">{cinemaName}</h3>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[#5C4433]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{addressText}</span>
                      </p>
                    </div>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A4600] hover:underline"
                    >
                      <span>Chỉ đường</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    {list.map((st) => {
                      const available = st.state === 'on_sale';
                      const isSelected = selectedShowtime?.id === st.id;
                      const timeText = formatVietnamTime(st.startsAt);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!available}
                          aria-disabled={!available}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedShowtime(st)}
                          className={cn(
                            'inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]',
                            !available
                              ? 'cursor-not-allowed border-[#E5D2BC] bg-[#F2DFCA]/40 text-[#5C4433]/60'
                              : isSelected
                                ? 'border-[#D56301] bg-[#261305] text-[#FFF9F3] ring-2 ring-[#D56301]'
                                : 'border-[#D7C4B0] bg-[#FFF9F3] text-[#261305] hover:border-[#9A4600] hover:bg-[#F2DFCA]',
                          )}
                        >
                          <span>{timeText}</span>
                          <span className="text-xs font-normal opacity-80">{st.format}</span>
                          {!available && <span className="text-xs">(Hết suất)</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Espresso Booking Action Bar (MOVIE_DETAIL_SPEC.md §2 & §3) */}
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-lg border border-[#4A2B13] bg-[#261305] p-5 text-[#FFF9F3] sm:flex-row sm:items-center">
          <div className="text-sm">
            {selectedShowtime ? (
              <p>
                <span className="text-[#F4B057]">Suất chiếu đã chọn:</span>{' '}
                <strong className="font-semibold">
                  {selectedCinemaName ?? 'CINEMAHUB'} • {formatVietnamTime(selectedShowtime.startsAt)} •{' '}
                  {selectedShowtime.format}
                </strong>
              </p>
            ) : (
              <p className="text-[#FFF9F3]/85">
                Vui lòng chọn một suất chiếu còn mở bán để tiếp tục chọn ghế.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedShowtime}
            aria-disabled={!selectedShowtime}
            onClick={() => {
              if (!selectedShowtime) return;
              navigate(`/booking/seats?showtimeId=${encodeURIComponent(selectedShowtime.id)}`);
            }}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[#B85200] px-6 text-sm font-bold text-[#FFF9F3] transition-colors hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057] disabled:cursor-not-allowed disabled:bg-[#5C4433] disabled:text-[#FFF9F3]/60"
          >
            Chọn ghế
          </button>
        </div>
      </section>
    </div>
  );
}
