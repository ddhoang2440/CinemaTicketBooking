import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '@/lib/api/client';
import { cancelBooking, fetchBooking, type BookingDetail } from '@/features/bookings/api';
import {
  errorMessage,
  formatShowtime,
  formatVnd,
  PAYMENT_STATUS_LABELS,
} from '@/features/bookings/format';
import { primaryButton, secondaryButton } from '@/features/bookings/styles';
import { Card, Notice, Skeleton } from '@/features/bookings/ui';
import { cn } from '@/lib/utils/cn';

/**
 * Ticket detail: per-seat QR (only for valid tickets), booking info and booking-level cancellation.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

type Ticket = BookingDetail['tickets'][number];

function ticketNotice(booking: BookingDetail, ticket: Ticket | undefined): string {
  if (booking.status === 'confirmed' && !ticket)
    return 'Đang phát hành vé. Vui lòng tải lại trang sau ít phút.';
  if (booking.status === 'pending_payment') return 'Đơn chưa được thanh toán nên chưa có vé.';
  if (booking.status === 'payment_failed' || booking.status === 'expired') {
    return 'Đơn không hoàn tất nên không có vé hợp lệ.';
  }
  if (
    booking.status === 'cancelled' ||
    booking.status === 'cancellation_pending' ||
    ticket?.status === 'cancelled'
  ) {
    return 'Vé đã hủy hoặc đang xử lý hủy, mã QR không còn hiệu lực.';
  }
  if (ticket?.status === 'used') return 'Vé đã được check-in, mã QR không còn hiệu lực.';
  return 'Không thể xác minh vé lúc này. Vui lòng thử lại sau.';
}

function cancelReason(booking: BookingDetail): string {
  if (booking.status !== 'confirmed') return 'Đơn đặt vé này không ở trạng thái có thể hủy.';
  if (booking.tickets.some((t) => t.status === 'used'))
    return 'Đã có vé được check-in nên không thể hủy.';
  return 'Chỉ có thể hủy vé trước suất chiếu ít nhất 120 phút.';
}

function CancelCard({ booking }: { booking: BookingDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const cancel = useMutation({
    mutationFn: () => cancelBooking(booking.id),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
      await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
    },
    onError: () => setOpen(false),
  });

  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancel.isPending) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, cancel.isPending]);

  return (
    <Card className="space-y-3" aria-labelledby="cancel-heading">
      <h2 id="cancel-heading" className="text-lg font-bold">
        Hủy vé & hoàn tiền
      </h2>
      <p className="text-sm text-[#261305]/75">
        Có thể hủy trước suất chiếu ít nhất 120 phút nếu chưa có vé nào được check-in. Yêu cầu hủy
        áp dụng cho toàn bộ đơn đặt vé.
      </p>
      {cancel.isError ? (
        <Notice tone="error" title="Không thể hủy vé">
          {errorMessage(cancel.error)}
        </Notice>
      ) : null}
      {cancel.isSuccess ? (
        <Notice tone="success" title="Đã gửi yêu cầu hủy vé">
          Trạng thái đơn sẽ được cập nhật theo kết quả từ hệ thống.
        </Notice>
      ) : null}
      <button
        type="button"
        className={booking.cancellable ? primaryButton : secondaryButton}
        disabled={!booking.cancellable || cancel.isPending}
        onClick={() => setOpen(true)}
      >
        {booking.status === 'cancellation_pending' ? 'Thử hoàn tiền lại' : 'Yêu cầu hủy vé'}
      </button>
      {!booking.cancellable ? (
        <p className="text-sm text-[#261305]/75">{cancelReason(booking)}</p>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#261305]/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6"
          >
            <h3 id="cancel-dialog-title" className="text-lg font-bold">
              Xác nhận hủy vé
            </h3>
            <p className="text-sm">
              Bạn đang yêu cầu hủy toàn bộ đơn đặt vé {booking.bookingCode}. Số tiền hoàn mô phỏng:{' '}
              <span className="font-bold tabular-nums">{formatVnd(booking.totalVnd)}</span>.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className={secondaryButton}
                disabled={cancel.isPending}
                onClick={() => setOpen(false)}
              >
                Giữ vé
              </button>
              <button
                ref={confirmRef}
                type="button"
                className={primaryButton}
                disabled={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                {cancel.isPending ? 'Đang xử lý...' : 'Xác nhận hủy'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

export function TicketDetailPage() {
  const { bookingId = '' } = useParams();
  const query = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => fetchBooking(bookingId),
    staleTime: 0,
  });
  const [selected, setSelected] = useState(0);

  const back = (
    <Link
      to="/my-tickets"
      className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-[#B85200] hover:underline"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Quay lại Vé của tôi
    </Link>
  );

  let content;
  if (query.isPending) {
    content = <Skeleton label="Đang tải chi tiết vé" />;
  } else if (query.isError) {
    const notFound = query.error instanceof ApiClientError && query.error.status === 404;
    content = (
      <div className="space-y-3">
        <Notice tone="error" title={notFound ? 'Không tìm thấy vé' : 'Không thể tải chi tiết vé'}>
          {notFound
            ? 'Vé không tồn tại hoặc không thuộc tài khoản của bạn.'
            : errorMessage(query.error)}
        </Notice>
        {notFound ? null : (
          <button type="button" className={secondaryButton} onClick={() => void query.refetch()}>
            Thử lại
          </button>
        )}
      </div>
    );
  } else {
    const booking = query.data;
    const ticket = booking.tickets[selected] ?? booking.tickets[0];
    content = (
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {booking.tickets.length > 1 ? (
            <div role="group" aria-label="Chọn vé" className="flex flex-wrap gap-2">
              {booking.tickets.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t === ticket}
                  onClick={() => setSelected(i)}
                  className={cn(
                    'min-h-[44px] rounded-lg border px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#261305]',
                    t === ticket
                      ? 'border-[#B85200] bg-[#B85200] text-[#FFF9F3]'
                      : 'border-[#DEC0B1] bg-white',
                  )}
                >
                  Vé {i + 1} — Ghế {t.seatLabel}
                </button>
              ))}
            </div>
          ) : null}
          <Card className="flex flex-col items-center gap-3 text-center">
            {ticket ? (
              <p className="text-sm font-semibold">
                Ghế {ticket.seatLabel} •{' '}
                {ticket.status === 'valid'
                  ? 'Vé hợp lệ'
                  : ticket.status === 'used'
                    ? 'Đã check-in'
                    : 'Đã hủy'}
              </p>
            ) : null}
            {ticket?.qrCode ? (
              <>
                <div className="rounded-lg bg-white p-3">
                  <QRCodeSVG
                    value={ticket.qrCode}
                    size={200}
                    title={`Mã QR vé ghế ${ticket.seatLabel}`}
                  />
                </div>
                <p className="text-sm">Xuất trình mã QR này tại quầy soát vé.</p>
              </>
            ) : (
              <div className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-[#DEC0B1] p-6">
                <QrCode className="h-10 w-10 text-[#261305]/40" aria-hidden="true" />
                <p role="status" className="text-sm">
                  {ticketNotice(booking, ticket)}
                </p>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <Card aria-labelledby="info-heading">
            <h2 id="info-heading" className="mb-3 text-lg font-bold">
              Thông tin đặt vé
            </h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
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
                <dd className="tabular-nums">{formatShowtime(booking.showtime.startsAt)}</dd>
              </div>
              <div>
                <dt className="text-[#261305]/65">Mã đặt vé</dt>
                <dd className="font-semibold break-all">{booking.bookingCode}</dd>
              </div>
              <div>
                <dt className="text-[#261305]/65">Ghế</dt>
                <dd>{booking.seats.map((s) => s.label).join(', ')}</dd>
              </div>
              <div>
                <dt className="text-[#261305]/65">Thanh toán</dt>
                <dd>
                  {booking.payment
                    ? (PAYMENT_STATUS_LABELS[booking.payment.status] ?? booking.payment.status)
                    : 'Chưa có thông tin thanh toán'}
                </dd>
              </div>
              <div>
                <dt className="text-[#261305]/65">Tổng tiền</dt>
                <dd className="font-bold tabular-nums">{formatVnd(booking.totalVnd)}</dd>
              </div>
            </dl>
          </Card>
          <CancelCard booking={booking} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6">
      {back}
      <h1 className="mb-8 text-[32px] font-bold leading-10">Chi tiết vé</h1>
      {content}
    </div>
  );
}
