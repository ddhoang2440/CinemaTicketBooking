import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fetchBooking } from '@/features/bookings/api';
import { errorMessage, formatVnd } from '@/features/bookings/format';
import { primaryButton, secondaryButton } from '@/features/bookings/styles';
import { Card, Notice, PageHeading, Skeleton } from '@/features/bookings/ui';
import { mockComplete } from './api';

/**
 * Mock payment provider page: the customer chooses the simulated outcome.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */
export function PaymentPage() {
  const { paymentId = '' } = useParams();
  const [params] = useSearchParams();
  const bookingId = params.get('bookingId');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const booking = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => fetchBooking(bookingId as string),
    enabled: Boolean(bookingId),
  });

  const complete = useMutation({
    mutationFn: (outcome: 'succeeded' | 'failed') => mockComplete(paymentId, outcome),
    onSuccess: () => navigate(`/booking/result?bookingId=${bookingId}`),
    // The result may have reached core even if this call failed: show the real booking state.
    onError: () => queryClient.invalidateQueries({ queryKey: ['booking', bookingId] }),
  });

  if (!bookingId) {
    return (
      <Notice tone="error" title="Thiếu mã đặt vé">
        Không tìm thấy đơn cần thanh toán.
      </Notice>
    );
  }
  if (booking.isPending) return <Skeleton label="Đang tải thông tin thanh toán" rows={1} />;
  if (booking.isError) {
    return (
      <Notice tone="error" title="Không thể tải đơn đặt vé">
        {errorMessage(booking.error)}
      </Notice>
    );
  }

  const payable = booking.data.status === 'pending_payment';

  return (
    <div className="mx-auto max-w-[560px]">
      <PageHeading title="Cổng thanh toán mô phỏng" />
      <Card className="space-y-4">
        <Notice tone="info" title="Thanh toán mô phỏng — không trừ tiền thật">
          Đây là trang giả lập nhà cung cấp thanh toán, chỉ dùng để demo.
        </Notice>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Mã đặt vé</dt>
            <dd className="font-semibold">{booking.data.bookingCode}</dd>
          </div>
          <div className="flex justify-between text-base font-bold tabular-nums">
            <dt>Số tiền</dt>
            <dd>{formatVnd(booking.data.totalVnd)}</dd>
          </div>
        </dl>
        {!payable ? (
          <Notice tone="info">
            Đơn này không còn chờ thanh toán.{' '}
            <Link className="underline" to={`/booking/result?bookingId=${bookingId}`}>
              Xem kết quả
            </Link>
          </Notice>
        ) : null}
        {complete.isError ? (
          <Notice tone="error" title="Không thể hoàn tất thanh toán">
            {errorMessage(complete.error)}
          </Notice>
        ) : null}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            className={primaryButton}
            disabled={!payable || complete.isPending}
            onClick={() => complete.mutate('succeeded')}
          >
            Xác nhận thanh toán
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={!payable || complete.isPending}
            onClick={() => complete.mutate('failed')}
          >
            Giả lập thanh toán thất bại
          </button>
        </div>
      </Card>
    </div>
  );
}
