import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchBooking, type BookingDetail } from './api';
import { errorMessage, formatShowtime, formatVnd } from './format';
import { primaryButton, secondaryButton } from './styles';
import { Card, Notice, PageHeading, Skeleton } from './ui';

/**
 * Booking result: reports the authoritative booking outcome; never renders a QR code.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export interface BookingResultPageProps {
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
}

function Summary({ booking }: { booking: BookingDetail }) {
  const ticketTotal = booking.seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
  const concessionTotal = booking.concessions.reduce(
    (sum, c) => sum + c.quantity * c.unitPriceVnd,
    0,
  );
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          Mã đặt vé: <span className="font-bold">{booking.bookingCode}</span>
        </p>
      </div>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-[#261305]/65">Phim</dt>
          <dd className="font-semibold">
            {booking.movie.title} ({booking.showtime.format})
          </dd>
        </div>
        <div>
          <dt className="text-[#261305]/65">Rạp</dt>
          <dd>
            {booking.cinema.name} — {booking.auditorium.name}
          </dd>
        </div>
        <div>
          <dt className="text-[#261305]/65">Suất chiếu</dt>
          <dd>{formatShowtime(booking.showtime.startsAt)}</dd>
        </div>
        <div>
          <dt className="text-[#261305]/65">Ghế đã đặt</dt>
          <dd>
            {booking.seats.map((s) => s.label).join(', ')} ({booking.seats.length} ghế)
          </dd>
        </div>
      </dl>
      <dl className="space-y-1 border-t border-[#DEC0B1] pt-3 text-sm tabular-nums">
        <div className="flex justify-between">
          <dt>Vé xem phim</dt>
          <dd>{formatVnd(ticketTotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Bắp nước</dt>
          <dd>{formatVnd(concessionTotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Phương thức</dt>
          <dd>Thanh toán mô phỏng</dd>
        </div>
        <div className="flex justify-between text-base font-bold">
          <dt>Tổng cộng</dt>
          <dd>{formatVnd(booking.totalVnd)}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function BookingResultPage({
  pollIntervalMs = 2000,
  pollTimeoutMs = 30_000,
}: BookingResultPageProps) {
  const [params] = useSearchParams();
  const bookingId = params.get('bookingId');
  const [attempt, setAttempt] = useState(0);
  const startedAt = useRef(Date.now());
  const [timedOut, setTimedOut] = useState(false);

  const query = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => fetchBooking(bookingId as string),
    enabled: Boolean(bookingId),
    staleTime: 0,
    refetchInterval: (q) =>
      q.state.data?.status === 'pending_payment' && Date.now() - startedAt.current < pollTimeoutMs
        ? pollIntervalMs
        : false,
  });

  const status = query.data?.status;
  useEffect(() => {
    if (status !== 'pending_payment') {
      setTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), pollTimeoutMs);
    return () => clearTimeout(timer);
  }, [status, pollTimeoutMs, attempt]);

  const retry = () => {
    startedAt.current = Date.now();
    setTimedOut(false);
    setAttempt((n) => n + 1);
    void query.refetch();
  };

  if (!bookingId) {
    return (
      <Notice tone="error" title="Thiếu mã đặt vé">
        Không tìm thấy đơn đặt vé.
      </Notice>
    );
  }
  if (query.isPending) return <Skeleton label="Đang tải kết quả đặt vé" rows={1} />;
  if (query.isError || !query.data) {
    return (
      <div className="mx-auto max-w-[680px] space-y-4">
        <Notice tone="error" title="Không thể tải kết quả đặt vé">
          {errorMessage(query.error)}
        </Notice>
        <div className="flex gap-3">
          <button type="button" className={primaryButton} onClick={retry}>
            Thử lại
          </button>
          <Link className={secondaryButton} to="/my-tickets">
            Vé của tôi
          </Link>
        </div>
      </div>
    );
  }

  const booking = query.data;
  const ticketsIssued = booking.tickets.length > 0;
  let body;

  if (booking.status === 'confirmed' && ticketsIssued) {
    body = (
      <>
        <div className="mb-6 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F4B057]/30">
            <CheckCircle2 className="h-7 w-7 text-[#B85200]" aria-hidden="true" />
          </span>
          <h1 className="text-[32px] font-bold leading-10">Đặt vé thành công!</h1>
          <p className="mt-2 text-sm">
            Thanh toán đã được xác nhận. Vé của bạn đã sẵn sàng trong mục Vé của tôi.
          </p>
        </div>
        <Summary booking={booking} />
        <p className="mt-4 text-center text-xs text-[#261305]/70">
          Thông tin vé cũng sẽ được gửi đến email tài khoản của bạn.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link className={primaryButton} to={`/my-tickets/${booking.id}`}>
            Xem vé của tôi
          </Link>
          <Link className={secondaryButton} to="/">
            Về trang chủ
          </Link>
        </div>
      </>
    );
  } else if (booking.status === 'confirmed') {
    body = (
      <>
        <PageHeading title="Đang phát hành vé" />
        <Notice tone="info" title="Thanh toán đã được xác nhận">
          Hệ thống đang phát hành vé, vui lòng kiểm tra lại sau ít phút. Bạn không cần thanh toán
          lại.
        </Notice>
        <div className="mt-4">
          <button type="button" className={primaryButton} onClick={retry}>
            Kiểm tra lại
          </button>
        </div>
      </>
    );
  } else if (booking.status === 'payment_failed') {
    body = (
      <>
        <PageHeading title="Thanh toán không thành công" />
        <Notice tone="error" title="Thanh toán thất bại">
          Đơn đặt vé chưa được xác nhận và không có vé nào được phát hành. Ghế giữ có thể đã hết
          hạn; hãy chọn lại ghế để thử lại.
        </Notice>
        <div className="mt-4">
          <Link className={primaryButton} to="/showtimes">
            Chọn lại ghế
          </Link>
        </div>
      </>
    );
  } else if (booking.status === 'expired') {
    body = (
      <>
        <PageHeading title="Hết thời gian giữ ghế" />
        <Notice tone="error" title="Ghế không còn được giữ">
          Thời gian giữ ghế đã hết trước khi thanh toán hoàn tất. Hãy quay lại chọn ghế để tạo lượt
          giữ ghế mới.
          {booking.payment?.status === 'refunded'
            ? ' Khoản thanh toán đến trễ đã được hoàn tiền mô phỏng.'
            : null}
        </Notice>
        <div className="mt-4">
          <Link className={primaryButton} to="/showtimes">
            Chọn lại ghế
          </Link>
        </div>
      </>
    );
  } else if (booking.status === 'pending_payment') {
    body = timedOut ? (
      <>
        <PageHeading title="Chưa xác định được kết quả" />
        <Notice tone="info" title="Chúng tôi đang xác minh thanh toán">
          Kết quả chưa được xác nhận. Vui lòng không thanh toán lại; hãy thử lại sau ít phút.
        </Notice>
        <div className="mt-4 flex gap-3">
          <button type="button" className={primaryButton} onClick={retry}>
            Thử lại
          </button>
          <Link className={secondaryButton} to="/my-tickets">
            Vé của tôi
          </Link>
        </div>
      </>
    ) : (
      <>
        <PageHeading title="Đang xử lý thanh toán" />
        <div aria-live="polite">
          <Notice tone="info" title="Đang xác nhận thanh toán...">
            Vui lòng chờ trong giây lát, không đóng trang này.
          </Notice>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <PageHeading title="Đơn đặt vé đã hủy" />
        <Notice tone="info">Đơn đặt vé này đã hủy hoặc đang được hoàn tiền.</Notice>
        <div className="mt-4">
          <Link className={secondaryButton} to="/my-tickets">
            Vé của tôi
          </Link>
        </div>
      </>
    );
  }

  return <div className="mx-auto w-full max-w-[680px]">{body}</div>;
}
