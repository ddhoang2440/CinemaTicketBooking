import { ArrowRight, Flame } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { MovieDto } from '@/features/movies/api/moviesApi';
import { formatViDate } from '@/features/movies/utils/format';

export interface MovieCardProps {
  movie: MovieDto;
}

export function MovieCard({ movie }: MovieCardProps) {
  const [imgError, setImgError] = useState(false);
  const isNowShowing = movie.status === 'now_showing' || movie.status === 'active';
  const formattedRelease = formatViDate(movie.releaseDate);
  const primaryFormat = movie.formats && movie.formats.length > 0 ? movie.formats.join('/') : null;

  return (
    <article className="group flex h-full flex-col">
      {/* Track 1: 2:3 Poster Frame (borderless card, flat placeholder fallback) */}
      <Link
        to={`/movies/${movie.id}`}
        aria-label={`Xem chi tiết phim ${movie.title}`}
        className="block w-full overflow-hidden rounded-lg border border-[#E5D2BC] bg-[#F2DFCA] transition-colors duration-150 group-hover:border-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF9F3]"
      >
        <div className="relative aspect-[2/3] w-full">
          {isNowShowing && movie.isHot && (
            <span className="absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded bg-[#B85200] px-2 py-0.5 text-xs font-bold text-[#FFF9F3]">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>HOT</span>
            </span>
          )}
          {movie.posterUrl && !imgError ? (
            <img
              src={movie.posterUrl}
              alt={`Áp phích phim ${movie.title}`}
              loading="lazy"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#5C4433]">
                Áp phích 2:3
              </span>
              <span className="mt-2 text-sm font-semibold text-[#261305]">{movie.title}</span>
            </div>
          )}
        </div>
      </Link>

      {/* Track 2: Full Vietnamese Title (2-line track, never single-line truncate) */}
      <h3 className="mt-3 min-h-[44px] text-[15px] font-semibold leading-[22px] text-[#261305]">
        <Link
          to={`/movies/${movie.id}`}
          className="hover:text-[#9A4600] focus-visible:outline-none focus-visible:underline"
        >
          {movie.title}
        </Link>
      </h3>

      {/* Track 3: Consistent Metadata Track */}
      <p className="mt-1 min-h-[36px] text-[13px] leading-[18px] text-[#5C4433]">
        <span>{movie.ageRating}</span>
        <span aria-hidden="true"> • </span>
        <span>{movie.durationMin} phút</span>
        {isNowShowing && primaryFormat ? (
          <>
            <span aria-hidden="true"> • </span>
            <span>{primaryFormat}</span>
          </>
        ) : null}
        {!isNowShowing && formattedRelease ? (
          <>
            <span aria-hidden="true"> • </span>
            <span>Khởi chiếu {formattedRelease}</span>
          </>
        ) : null}
      </p>

      {/* Track 4: Baseline-aligned Text Action (never filled Orange CTA on MovieCard) */}
      <div className="mt-auto pt-2">
        <Link
          to={`/movies/${movie.id}`}
          className="inline-flex items-center gap-1 text-[13px] font-bold text-[#9A4600] transition-colors hover:text-[#261305] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF9F3]"
        >
          <span>{isNowShowing ? 'Xem suất chiếu' : 'Xem chi tiết'}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
