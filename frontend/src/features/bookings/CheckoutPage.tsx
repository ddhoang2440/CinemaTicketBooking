import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { startPayment } from '@/features/payments/api';
import { useAuth } from '@/lib/auth/useAuth';
import {
  createBooking,
  fetchConcessions,
  fetchHold,
  fetchProfile,
  fetchShowtime,
  fetchShowtimeSeats,
} from './api';
import { errorMessage, formatCountdown, formatShowtime, formatVnd } from './format';
import { inputClass, primaryButton } from './styles';
import { Card, Notice, PageHeading, Skeleton } from './ui';

/**
 * Checkout (member only): account info, concessions, mock payment method and server-priced summary.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

const MAX_QTY = 20;

const contactSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên').max(120, 'Tối đa 120 ký tự'),
  email: z.string().trim().email('Email không hợp lệ').max(255),
  phone: z.string().trim().max(20, 'Tối đa 20 ký tự').optional(),
});
type ContactForm = z.infer<typeof contactSchema>;

function useRemainingMs(expiresAt: string | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return expiresAt ? new Date(expiresAt).getTime() - now : null;
}

export function CheckoutPage() {
  const [params] = useSearchParams();
  const holdId = params.get('holdId');
  const navigate = useNavigate();
  const { user } = useAuth();

  // One key per checkout attempt: retries & F5 reloads replay POST /bookings and POST /payments idempotently.
  const [idempotencyKey] = useState(() => {
    const fallback = crypto.randomUUID();
    if (!holdId || typeof window === 'undefined') return fallback;
    try {
      const storageKey = `cinema_checkout_idem:${holdId}`;
      const existing = window.sessionStorage.getItem(storageKey);
      if (existing) return existing;
      window.sessionStorage.setItem(storageKey, fallback);
      return fallback;
    } catch {
      return fallback;
    }
  });
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  // Once the booking exists its items are fixed: a retry replays it, so the cart is locked.
  const [bookingCreated, setBookingCreated] = useState(false);

  const holdQuery = useQuery({
    queryKey: ['hold', holdId],
    queryFn: () => fetchHold(holdId as string),
    enabled: Boolean(holdId),
  });
  const hold = holdQuery.data;
  const showtimeId = hold?.showtimeId;
  const showtimeQuery = useQuery({
    queryKey: ['showtime', showtimeId],
    queryFn: () => fetchShowtime(showtimeId as string),
    enabled: Boolean(showtimeId),
  });
  const seatsQuery = useQuery({
    queryKey: ['showtime-seats', showtimeId],
    queryFn: () => fetchShowtimeSeats(showtimeId as string),
    enabled: Boolean(showtimeId),
  });
  const concessionsQuery = useQuery({ queryKey: ['concessions'], queryFn: fetchConcessions });
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: fetchProfile, retry: false });

  const profileEmail = profileQuery.data?.email ?? user?.email ?? '';
  const form = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    defaultValues: { fullName: '', email: '', phone: '' },
  });

  // Prefill once the profile has settled (falls back to the signed-in user when /users/me lacks fields).
  const profileSettled = !profileQuery.isPending;
  useEffect(() => {
    if (!profileSettled) return;
    form.reset({
      fullName: profileQuery.data?.fullName ?? user?.fullName ?? '',
      email: profileEmail,
      phone: profileQuery.data?.phone ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileSettled]);

  const remainingMs = useRemainingMs(hold?.expiresAt);
  const holdExpired = hold ? hold.status !== 'active' || (remainingMs ?? 1) <= 0 : false;

  const concessions = useMemo(
    () => (concessionsQuery.data ?? []).filter((c) => c.isAvailable),
    [concessionsQuery.data],
  );
  const concessionTotal = concessions.reduce(
    (sum, c) => sum + c.unitPriceVnd * (quantities[c.id] ?? 0),
    0,
  );
  const ticketTotal = hold?.totalVnd ?? 0;

  const seatLabels = useMemo(() => {
    if (!hold || !seatsQuery.data) return [];
    const byId = new Map(seatsQuery.data.map((s) => [s.id, `${s.row}${s.number}`]));
    return hold.seatIds
      .map((id) => byId.get(id))
      .filter((l): l is string => Boolean(l))
      .sort();
  }, [hold, seatsQuery.data]);

  const pay = useMutation({
    mutationFn: async (contact: ContactForm) => {
      const booking = await createBooking(
        {
          holdGroupId: holdId as string,
          contact: {
            fullName: contact.fullName,
            email: contact.email,
            ...(contact.phone ? { phone: contact.phone } : {}),
          },
          concessions: Object.entries(quantities)
            .filter(([, quantity]) => quantity > 0)
            .map(([concessionId, quantity]) => ({ concessionId, quantity })),
        },
        idempotencyKey,
      );
      setBookingCreated(true);
      const payment = await startPayment(booking.id, idempotencyKey);
      return { bookingId: booking.id, paymentId: payment.paymentId };
    },
    onSuccess: ({ bookingId, paymentId }) =>
      navigate(`/booking/payment/${paymentId}?bookingId=${bookingId}`),
  });

  if (!holdId) {
    return (
      <Notice tone="error" title="Thiếu thông tin giữ ghế">
        Không tìm thấy phiên giữ ghế.{' '}
        <Link className="underline" to="/showtimes">
          Chọn lại suất chiếu
        </Link>
      </Notice>
    );
  }
  if (holdQuery.isPending) return <Skeleton label="Đang tải thông tin thanh toán" />;
  if (holdQuery.isError || !hold) {
    return (
      <Notice tone="error" title="Không thể tải phiên giữ ghế">
        {errorMessage(holdQuery.error)}.{' '}
        <Link className="underline" to="/showtimes">
          Chọn lại suất chiếu
        </Link>
      </Notice>
    );
  }

  const setQuantity = (id: string, next: number) =>
    setQuantities((prev) => ({ ...prev, [id]: Math.min(MAX_QTY, Math.max(0, next)) }));
  const showtime = showtimeQuery.data;
  const emailLocked = profileEmail !== '';
  const canPay = !holdExpired && !pay.isPending;
  const error = pay.error as (Error & { code?: string }) | null;

  return (
    <div>
      <Link
        to="/showtimes"
        className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-[#B85200] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Quay lại chọn ghế
      </Link>
      <PageHeading
        title="Thanh toán"
        subtitle="Kiểm tra thông tin đặt vé, chọn bắp nước tùy chọn và xác nhận thanh toán."
      />

      <form
        onSubmit={form.handleSubmit((values) => pay.mutate(values))}
        noValidate
        className="grid gap-8 lg:grid-cols-12"
      >
        <div className="space-y-6 lg:col-span-8">
          <Card aria-labelledby="account-heading">
            <h2 id="account-heading" className="text-lg font-bold">
              Thông tin tài khoản
            </h2>
            <p className="mb-4 text-sm text-[#261305]/75">
              Thông tin vé sẽ được liên kết với tài khoản của bạn.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="account-name" className="mb-1 block text-sm font-medium">
                  Họ và tên *
                </label>
                <input
                  id="account-name"
                  className={inputClass}
                  maxLength={120}
                  {...form.register('fullName')}
                />
                {form.formState.errors.fullName ? (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {form.formState.errors.fullName.message}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="account-email" className="mb-1 block text-sm font-medium">
                  Email *
                </label>
                <input
                  id="account-email"
                  type="email"
                  className={inputClass}
                  readOnly={emailLocked}
                  {...form.register('email')}
                />
                {form.formState.errors.email ? (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {form.formState.errors.email.message}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="account-phone" className="mb-1 block text-sm font-medium">
                  Số điện thoại (tùy chọn)
                </label>
                <input
                  id="account-phone"
                  type="tel"
                  className={inputClass}
                  maxLength={20}
                  {...form.register('phone')}
                />
                {form.formState.errors.phone ? (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {form.formState.errors.phone.message}
                  </p>
                ) : null}
              </div>
            </div>
          </Card>

          <Card aria-labelledby="concessions-heading">
            <h2 id="concessions-heading" className="mb-4 text-lg font-bold">
              Bắp nước (tùy chọn)
            </h2>
            {concessionsQuery.isPending ? (
              <p className="text-sm">Đang tải danh sách bắp nước...</p>
            ) : concessionsQuery.isError ? (
              <Notice tone="info">Không tải được bắp nước; bạn vẫn có thể thanh toán vé.</Notice>
            ) : (
              <ul className="divide-y divide-[#DEC0B1]">
                {concessions.map((c) => {
                  const qty = quantities[c.id] ?? 0;
                  return (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-medium">{c.name}</p>
                        <p className="text-sm tabular-nums text-[#261305]/75">
                          {formatVnd(c.unitPriceVnd)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`Giảm ${c.name}`}
                          disabled={qty <= 0 || pay.isPending || bookingCreated}
                          onClick={() => setQuantity(c.id, qty - 1)}
                          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#DEC0B1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#261305] disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span
                          aria-label={`Số lượng ${c.name}`}
                          className="w-6 text-center tabular-nums"
                        >
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tăng ${c.name}`}
                          disabled={qty >= MAX_QTY || pay.isPending || bookingCreated}
                          onClick={() => setQuantity(c.id, qty + 1)}
                          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#DEC0B1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#261305] disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="w-24 text-right text-sm tabular-nums">
                          {formatVnd(c.unitPriceVnd * qty)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card aria-labelledby="method-heading">
            <h2 id="method-heading" className="mb-3 text-lg font-bold">
              Phương thức thanh toán
            </h2>
            <div className="rounded-lg border border-[#B85200] bg-[#FFF1E4] p-4">
              <p className="font-semibold">Thanh toán mô phỏng</p>
              <p className="text-sm text-[#261305]/75">
                Chỉ dùng để demo, không trừ tiền thật và không cần nhập thông tin thẻ.
              </p>
            </div>
          </Card>
        </div>

        <aside className="lg:col-span-4">
          <Card aria-labelledby="summary-heading" className="space-y-4 lg:sticky lg:top-24">
            <h2 id="summary-heading" className="text-lg font-bold">
              Tóm tắt đặt vé
            </h2>
            <div
              role="status"
              className={`rounded-lg border p-3 text-sm ${holdExpired ? 'border-red-300 bg-red-50 text-red-900' : 'border-[#F4B057] bg-[#FFF1E4]'}`}
            >
              {holdExpired
                ? 'Thời gian giữ ghế đã hết.'
                : remainingMs !== null
                  ? `Giữ ghế còn ${formatCountdown(remainingMs)}`
                  : null}
            </div>
            <dl className="space-y-2 text-sm">
              {showtime?.movieTitle ? (
                <div>
                  <dt className="text-[#261305]/65">Phim</dt>
                  <dd className="font-semibold">{showtime.movieTitle}</dd>
                </div>
              ) : null}
              {showtime?.cinemaName ? (
                <div>
                  <dt className="text-[#261305]/65">Rạp</dt>
                  <dd>
                    {showtime.cinemaName}
                    {showtime.auditoriumName ? ` — ${showtime.auditoriumName}` : ''}
                  </dd>
                </div>
              ) : null}
              {showtime ? (
                <div>
                  <dt className="text-[#261305]/65">Suất chiếu</dt>
                  <dd>{formatShowtime(showtime.startsAt)}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-[#261305]/65">Ghế</dt>
                <dd>
                  {seatLabels.length > 0 ? `${seatLabels.join(', ')} ` : ''}({hold.seatIds.length}{' '}
                  ghế)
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
              <div className="flex justify-between text-base font-bold">
                <dt>Tổng cộng</dt>
                <dd>{formatVnd(ticketTotal + concessionTotal)}</dd>
              </div>
            </dl>
            <p className="text-xs text-[#261305]/65">
              Giá cuối cùng do hệ thống xác nhận khi tạo đơn.
            </p>

            {error ? (
              <Notice tone="error" title="Không thể thanh toán">
                {error.code === 'HOLD_EXPIRED' ? (
                  <>
                    Thời gian giữ ghế đã hết.{' '}
                    <Link className="underline" to="/showtimes">
                      Chọn lại suất chiếu
                    </Link>
                  </>
                ) : (
                  errorMessage(error)
                )}
              </Notice>
            ) : null}

            <button type="submit" disabled={!canPay} className={`${primaryButton} w-full`}>
              {pay.isPending ? 'Đang xử lý...' : 'Thanh toán'}
            </button>
          </Card>
        </aside>
      </form>
    </div>
  );
}
