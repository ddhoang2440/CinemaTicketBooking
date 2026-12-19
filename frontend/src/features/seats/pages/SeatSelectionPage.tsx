import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/common/PageContainer';
import { ErrorState } from '@/components/feedback/ErrorState';
import { seatsApi } from '@/features/seats/api/seatsApi';
import { BookingSummaryPanel } from '@/features/seats/components/BookingSummaryPanel';
import { SeatMapGrid } from '@/features/seats/components/SeatMapGrid';
import type { SeatHoldDto, SeatStateDto } from '@/features/seats/types';
import {
  createIdempotencyKey,
  getRemainingHoldSeconds,
  toggleSeatSelection,
} from '@/features/seats/utils/seatSelection';
import { showtimesApi } from '@/features/showtimes/api/showtimesApi';
import type { SeatQuoteDto, ShowtimeDto } from '@/features/showtimes/types';
import {
  formatShowtimeDate,
  formatShowtimeStateLabel,
  formatShowtimeTime,
  formatSubtitleLabel,
} from '@/features/showtimes/utils/formatters';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';

const PENDING_SELECTION_STORAGE_KEY = 'cinema_pending_seat_selection';

interface PendingSeatSelection {
  showtimeId: string;
  seatIds: string[];
}

export function SeatSelectionPage() {
  const params = useParams<{ showtimeId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const locationBookingContext = (
    location.state as {
      bookingContext?: { movieId?: string; showtimeId?: string; seatIds?: string[] };
    } | null
  )?.bookingContext;

  const showtimeId =
    params.showtimeId ?? searchParams.get('showtimeId') ?? locationBookingContext?.showtimeId ?? '';

  const [showtime, setShowtime] = useState<ShowtimeDto | null>(null);
  const [seats, setSeats] = useState<SeatStateDto[]>([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const [quote, setQuote] = useState<SeatQuoteDto | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [activeHold, setActiveHold] = useState<SeatHoldDto | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [holdSubmitting, setHoldSubmitting] = useState(false);
  const [releasingHold, setReleasingHold] = useState(false);
  const [holdError, setHoldError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const quoteReqSeqRef = useRef(0);
  const holdIdempotencyRef = useRef<{ key: string; signature: string } | null>(null);

  const loadShowtimeAndSeats = useCallback(async () => {
    if (!showtimeId) {
      setLoading(false);
      setLoadError('Thiếu mã suất chiếu (showtimeId). Vui lòng chọn suất chiếu từ lịch chiếu.');
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const [showtimeRes, seatsRes] = await Promise.all([
        showtimesApi.getShowtimeById(showtimeId),
        seatsApi.getShowtimeSeats(showtimeId),
      ]);
      setShowtime(showtimeRes.data);
      setSeats(seatsRes.data);

      // Restore pending selection after returning from login (location state or sessionStorage)
      try {
        let candidateSeatIds: string[] | null = null;
        if (
          locationBookingContext?.showtimeId === showtimeId &&
          Array.isArray(locationBookingContext.seatIds)
        ) {
          candidateSeatIds = locationBookingContext.seatIds;
        } else {
          const raw = sessionStorage.getItem(PENDING_SELECTION_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PendingSeatSelection;
            if (parsed.showtimeId === showtimeId && Array.isArray(parsed.seatIds)) {
              candidateSeatIds = parsed.seatIds;
            }
          }
        }
        sessionStorage.removeItem(PENDING_SELECTION_STORAGE_KEY);

        if (candidateSeatIds && candidateSeatIds.length > 0) {
          const availSet = new Set(
            seatsRes.data.filter((s) => s.status === 'available').map((s) => s.id),
          );
          const stillAvailable = candidateSeatIds.filter((id) => availSet.has(id));
          if (stillAvailable.length > 0) {
            setSelectedSeatIds(stillAvailable.slice(0, 8));
          }
          if (stillAvailable.length < candidateSeatIds.length) {
            setSelectionNotice(
              'Một số ghế bạn chọn trước đó đã có người khác giữ hoặc đặt. Vui lòng kiểm tra lại.',
            );
          }
        }
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Không thể tải sơ đồ ghế. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
  }, [showtimeId, locationBookingContext]);

  useEffect(() => {
    void loadShowtimeAndSeats();
  }, [loadShowtimeAndSeats]);

  // Fetch authoritative server quote whenever selectedSeatIds changes
  useEffect(() => {
    if (!showtimeId || selectedSeatIds.length === 0 || activeHold) {
      if (selectedSeatIds.length === 0) {
        setQuote(null);
        setQuoteError(null);
        setQuoteLoading(false);
      }
      return;
    }

    const reqSeq = ++quoteReqSeqRef.current;
    setQuoteLoading(true);
    setQuoteError(null);

    showtimesApi
      .quoteSeats(showtimeId, selectedSeatIds)
      .then((res) => {
        if (quoteReqSeqRef.current !== reqSeq) return;
        setQuote(res.data);
      })
      .catch((err) => {
        if (quoteReqSeqRef.current !== reqSeq) return;
        setQuote(null);
        setQuoteError(
          err instanceof Error ? err.message : 'Không thể lấy báo giá từ hệ thống.',
        );
      })
      .finally(() => {
        if (quoteReqSeqRef.current === reqSeq) {
          setQuoteLoading(false);
        }
      });
  }, [showtimeId, selectedSeatIds, activeHold]);

  // Server-confirmed hold countdown timer (only runs when activeHold exists)
  useEffect(() => {
    if (!activeHold) {
      setRemainingSeconds(0);
      return;
    }

    const tick = () => {
      const remaining = getRemainingHoldSeconds(activeHold.expiresAt);
      setRemainingSeconds(remaining);
      if (remaining <= 0) {
        setActiveHold(null);
        setSelectedSeatIds([]);
        setHoldError('Thời gian giữ ghế 5 phút đã hết hạn. Vui lòng chọn lại ghế.');
        void loadShowtimeAndSeats();
      }
    };

    tick();
    const timerId = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timerId);
    };
  }, [activeHold, loadShowtimeAndSeats]);

  const handleToggleSeat = (targetSeat: SeatStateDto) => {
    if (activeHold) return;
    setHoldError(null);
    const result = toggleSeatSelection(selectedSeatIds, targetSeat, seats);
    setSelectedSeatIds(result.nextSeatIds);
    setSelectionNotice(result.error);
  };

  const handleRefreshSeats = async () => {
    if (!showtimeId) return;
    try {
      const seatsRes = await seatsApi.getShowtimeSeats(showtimeId);
      setSeats(seatsRes.data);
      const availSet = new Set(
        seatsRes.data.filter((s) => s.status === 'available').map((s) => s.id),
      );
      setSelectedSeatIds((prev) => prev.filter((id) => availSet.has(id)));
    } catch {
      // keep existing error notice
    }
  };

  const handleCreateHoldOrLogin = async () => {
    if (!showtime || selectedSeatIds.length === 0) return;
    setHoldError(null);

    if (!isAuthenticated) {
      try {
        sessionStorage.setItem(
          PENDING_SELECTION_STORAGE_KEY,
          JSON.stringify({ showtimeId: showtime.id, seatIds: selectedSeatIds }),
        );
      } catch {
        // ignore
      }
      navigate('/login', {
        state: {
          returnTo: '/booking/seats',
          bookingContext: {
            movieId: showtime.movieId,
            showtimeId: showtime.id,
            seatIds: selectedSeatIds,
          },
        },
      });
      return;
    }

    const sortedSignature = `${showtime.id}:${[...selectedSeatIds].sort().join(',')}`;
    if (!holdIdempotencyRef.current || holdIdempotencyRef.current.signature !== sortedSignature) {
      holdIdempotencyRef.current = {
        key: createIdempotencyKey('hold'),
        signature: sortedSignature,
      };
    }

    setHoldSubmitting(true);
    try {
      const res = await seatsApi.createSeatHold(
        showtime.id,
        selectedSeatIds,
        holdIdempotencyRef.current.key,
      );
      setActiveHold(res.data);
      setRemainingSeconds(getRemainingHoldSeconds(res.data.expiresAt));
    } catch (err) {
      holdIdempotencyRef.current = null;
      if (err instanceof ApiClientError && err.status === 401) {
        navigate('/login', {
        state: {
          returnTo: '/booking/seats',
          bookingContext: {
            movieId: showtime.movieId,
            showtimeId: showtime.id,
            seatIds: selectedSeatIds,
          },
        },
      });
        return;
      }
      if (
        err instanceof ApiClientError &&
        (err.code === 'SEAT_UNAVAILABLE' || err.code === 'SHOWTIME_NOT_ON_SALE' || err.status === 409)
      ) {
        setHoldError(
          err.message ||
            'Ghế bạn chọn vừa được người khác giữ hoặc đặt. Sơ đồ ghế đã được làm mới.',
        );
        await handleRefreshSeats();
      } else {
        setHoldError(
          err instanceof Error ? err.message : 'Không thể giữ ghế lúc này. Vui lòng thử lại.',
        );
      }
    } finally {
      setHoldSubmitting(false);
    }
  };

  const handleReleaseHold = async () => {
    if (!activeHold) return;
    setReleasingHold(true);
    setHoldError(null);
    try {
      await seatsApi.releaseSeatHold(activeHold.id);
      setActiveHold(null);
      setSelectedSeatIds([]);
      holdIdempotencyRef.current = null;
      await handleRefreshSeats();
    } catch (err) {
      setHoldError(
        err instanceof Error ? err.message : 'Không thể giải phóng ghế. Vui lòng thử lại.',
      );
    } finally {
      setReleasingHold(false);
    }
  };

  const handleProceedToCheckout = () => {
    if (!activeHold || !showtime) return;
    navigate(`/booking/checkout?holdId=${encodeURIComponent(activeHold.id)}&showtimeId=${encodeURIComponent(showtime.id)}`, {
      state: { hold: activeHold, showtime },
    });
  };

  if (loading) {
    return (
      <PageContainer>
        <div aria-busy="true" aria-label="Đang tải sơ đồ ghế" className="grid gap-6 lg:grid-cols-12">
          <div className="h-96 rounded-xl bg-[#F2DFCA]/60 lg:col-span-8" />
          <div className="h-96 rounded-xl bg-[#F2DFCA]/60 lg:col-span-4" />
        </div>
      </PageContainer>
    );
  }

  if (loadError || !showtime) {
    return (
      <PageContainer>
        <ErrorState
          title="Không thể mở trang chọn ghế"
          message={loadError ?? 'Không tìm thấy suất chiếu.'}
          onRetry={() => {
            void loadShowtimeAndSeats();
          }}
        />
        <Link
          to="/showtimes"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#9A4600] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại lịch chiếu</span>
        </Link>
      </PageContainer>
    );
  }

  const isShowtimeClosed = showtime.state !== 'on_sale';
  const subtitleLabel = formatSubtitleLabel(showtime.subtitleType);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/showtimes"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#B85200] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quay lại lịch chiếu</span>
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold text-[#261305] sm:text-3xl">Chọn ghế</h1>
          <p className="mt-1 text-sm text-[#5C4433]">
            {showtime.movieTitle ?? 'Phim đã chọn'} • {showtime.cinemaName ?? 'Rạp CINEMAHUB'} •{' '}
            {formatShowtimeDate(showtime.startsAt)} • {formatShowtimeTime(showtime.startsAt)} •{' '}
            {showtime.format}
            {subtitleLabel ? ` ${subtitleLabel}` : ''}
            {showtime.auditoriumName ? ` • ${showtime.auditoriumName}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void handleRefreshSeats();
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D7C4B0] bg-white px-3 text-xs font-semibold text-[#261305] hover:bg-[#F2DFCA]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Làm mới sơ đồ</span>
        </button>
      </div>

      {isShowtimeClosed && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-lg border border-[#9A4600]/40 bg-[#FFF2E2] p-4 text-sm text-[#261305]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-[#9A4600]" aria-hidden="true" />
          <span>
            Suất chiếu hiện ở trạng thái <strong>{formatShowtimeStateLabel(showtime.state)}</strong>{' '}
            và không thể giữ ghế mới.
          </span>
        </div>
      )}

      {selectionNotice && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-[#D56301]/50 bg-[#FFF2E2] px-4 py-2.5 text-sm font-medium text-[#9A4600]"
        >
          {selectionNotice}
        </div>
      )}

      {holdError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {holdError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <SeatMapGrid
            seats={seats}
            selectedSeatIds={selectedSeatIds}
            disabled={isShowtimeClosed || Boolean(activeHold)}
            onToggleSeat={handleToggleSeat}
          />
        </div>

        <div className="lg:col-span-4">
          <BookingSummaryPanel
            showtime={showtime}
            seats={seats}
            selectedSeatIds={selectedSeatIds}
            quote={quote}
            quoteLoading={quoteLoading}
            quoteError={quoteError}
            activeHold={activeHold}
            remainingSeconds={remainingSeconds}
            holdSubmitting={holdSubmitting}
            releasingHold={releasingHold}
            isAuthenticated={isAuthenticated}
            onCreateHoldOrLogin={() => {
              void handleCreateHoldOrLogin();
            }}
            onReleaseHold={() => {
              void handleReleaseHold();
            }}
            onProceedToCheckout={handleProceedToCheckout}
          />
        </div>
      </div>
    </div>
  );
}

