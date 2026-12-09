import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock3,
  RefreshCw,
  ScanLine,
  Search,
  Ticket,
  XCircle,
} from 'lucide-react';
import { formatVietnamDateTime } from '@/lib/utils/format';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import {
  confirmQrCheckin,
  fetchCinemas,
  fetchShowtimeAttendees,
  fetchShowtimesByCinema,
  verifyQrTicket,
  type CheckinConfirmResponse,
  type CheckinVerificationResponse,
  type CinemaOption,
  type ShowtimeAttendee,
  type ShowtimeOption,
} from './checkins.api';

type CheckinFeedback =
  | { kind: 'verify-valid'; data: CheckinVerificationResponse }
  | { kind: 'verify-invalid'; data: CheckinVerificationResponse }
  | { kind: 'checkin-success'; data: CheckinConfirmResponse }
  | { kind: 'error'; message: string };

export function CheckinPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const assignedCinemaId = user?.cinemaId ?? '';

  const [cinemas, setCinemas] = useState<CinemaOption[]>([]);
  const [selectedCinemaId, setSelectedCinemaId] = useState<string>(assignedCinemaId);
  const [showtimes, setShowtimes] = useState<ShowtimeOption[]>([]);
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string>('');

  const [qrCode, setQrCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<CheckinFeedback | null>(null);

  const [attendees, setAttendees] = useState<ShowtimeAttendee[]>([]);
  const [loadingAttendees, setLoadingAttendees] = useState(false);
  const [attendeeFilter, setAttendeeFilter] = useState('');

  useEffect(() => {
    if (!isAdmin && assignedCinemaId) {
      setSelectedCinemaId(assignedCinemaId);
    }
  }, [isAdmin, assignedCinemaId]);

  useEffect(() => {
    let active = true;
    fetchCinemas()
      .then((list) => {
        if (!active) return;
        setCinemas(list);
        if (isAdmin && !selectedCinemaId && list.length > 0) {
          setSelectedCinemaId(list[0]!.id);
        }
      })
      .catch(() => {
        // Fallback when cinemas cannot be loaded
      });
    return () => {
      active = false;
    };
  }, [isAdmin, selectedCinemaId]);

  useEffect(() => {
    if (!selectedCinemaId) {
      setShowtimes([]);
      setSelectedShowtimeId('');
      return;
    }

    let active = true;
    fetchShowtimesByCinema(selectedCinemaId)
      .then((list) => {
        if (!active) return;
        setShowtimes(list);
        setSelectedShowtimeId((prev) =>
          list.some((s) => s.id === prev) ? prev : (list[0]?.id ?? ''),
        );
      })
      .catch(() => {
        if (active) setShowtimes([]);
      });
    return () => {
      active = false;
    };
  }, [selectedCinemaId]);

  const loadAttendees = useCallback(async (showtimeId: string) => {
    if (!showtimeId) {
      setAttendees([]);
      return;
    }
    setLoadingAttendees(true);
    try {
      const data = await fetchShowtimeAttendees(showtimeId);
      setAttendees(data.attendees);
    } catch {
      setAttendees([]);
    } finally {
      setLoadingAttendees(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendees(selectedShowtimeId);
  }, [selectedShowtimeId, loadAttendees]);

  const handleVerify = async () => {
    if (!selectedShowtimeId || !qrCode.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await verifyQrTicket({
        qrCode: qrCode.trim(),
        showtimeId: selectedShowtimeId,
      });
      setFeedback({
        kind: res.valid ? 'verify-valid' : 'verify-invalid',
        data: res,
      });
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể kiểm tra mã QR lúc này.';
      setFeedback({ kind: 'error', message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckin = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedShowtimeId || !qrCode.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await confirmQrCheckin({
        qrCode: qrCode.trim(),
        showtimeId: selectedShowtimeId,
      });
      setFeedback({ kind: 'checkin-success', data: res });
      setQrCode('');
      await loadAttendees(selectedShowtimeId);
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Check-in thất bại. Vui lòng thử lại.';
      setFeedback({ kind: 'error', message });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAttendees = useMemo(() => {
    const q = attendeeFilter.trim().toLowerCase();
    if (!q) return attendees;
    return attendees.filter(
      (a) =>
        a.bookingCode.toLowerCase().includes(q) ||
        a.customerName.toLowerCase().includes(q) ||
        a.seatLabel.toLowerCase().includes(q),
    );
  }, [attendees, attendeeFilter]);

  const checkedInCount = useMemo(
    () => attendees.filter((a) => a.checkedInAt !== null).length,
    [attendees],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#261305]">Soát vé QR & Check-in</h1>
          <p className="mt-1 text-sm text-[#5C4433]">
            Kiểm tra và xác nhận vé điện tử trong khung giờ hợp lệ [-30, +30] phút quanh giờ chiếu.
          </p>
        </div>
        {selectedShowtimeId && (
          <button
            type="button"
            onClick={() => void loadAttendees(selectedShowtimeId)}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] px-3.5 text-sm font-medium text-[#261305] hover:bg-[#F2DFCA]/60"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Làm mới danh sách</span>
          </button>
        )}
      </div>

      {/* Bộ lọc Rạp & Suất chiếu */}
      <section className="rounded-xl border border-[#E5D2BC] bg-[#F2DFCA]/35 p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="checkin-cinema" className="block text-sm font-semibold text-[#261305]">
              Cụm rạp phụ trách
            </label>
            <select
              id="checkin-cinema"
              value={selectedCinemaId}
              disabled={!isAdmin}
              onChange={(e) => setSelectedCinemaId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305] disabled:bg-[#F2DFCA]/50 disabled:text-[#5C4433]"
            >
              {cinemas.length === 0 && (
                <option value={selectedCinemaId}>
                  {selectedCinemaId ? `Rạp (${selectedCinemaId.slice(0, 8)}...)` : 'Đang tải rạp...'}
                </option>
              )}
              {cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="checkin-showtime" className="block text-sm font-semibold text-[#261305]">
              Suất chiếu đang soát vé
            </label>
            <select
              id="checkin-showtime"
              value={selectedShowtimeId}
              onChange={(e) => setSelectedShowtimeId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
            >
              {showtimes.length === 0 ? (
                <option value="">Không có suất chiếu khả dụng</option>
              ) : (
                showtimes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.movieTitle} — {s.auditoriumName} (
                    {s.startsAt ? formatVietnamDateTime(s.startsAt) : 'Chưa rõ giờ'})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </section>

      {/* Form quét / nhập mã QR */}
      <section className="rounded-xl border border-[#E5D2BC] bg-white p-4 sm:p-6">
        <form onSubmit={handleCheckin} className="space-y-4">
          <div>
            <label htmlFor="qr-code-input" className="block text-sm font-semibold text-[#261305]">
              Mã vé QR (tối thiểu 12 ký tự)
            </label>
            <div className="mt-1.5 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <ScanLine
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C4433]"
                  aria-hidden="true"
                />
                <input
                  id="qr-code-input"
                  type="text"
                  value={qrCode}
                  onChange={(e) => setQrCode(e.target.value)}
                  placeholder="Quét hoặc dán mã QR từ vé của khách..."
                  className="h-11 w-full rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] pl-9 pr-3 text-sm text-[#261305] focus:border-[#B85200] focus:outline-none focus:ring-2 focus:ring-[#B85200]/25"
                />
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={submitting || !selectedShowtimeId || !qrCode.trim()}
                  onClick={() => void handleVerify()}
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-[#261305] px-4 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Kiểm tra vé
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedShowtimeId || qrCode.trim().length < 12}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#B85200] px-5 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Đang xử lý...' : 'Xác nhận Check-in'}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Kết quả soát vé (trạng thái tường minh bằng Icon + Chữ + Màu) */}
        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 rounded-lg border p-4 ${
              feedback.kind === 'checkin-success' || feedback.kind === 'verify-valid'
                ? 'border-emerald-700/30 bg-emerald-50 text-emerald-950'
                : 'border-red-700/30 bg-red-50 text-red-950'
            }`}
          >
            {feedback.kind === 'checkin-success' && (
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-bold">Check-in thành công!</p>
                  <p className="mt-1">
                    Khách hàng: <strong>{feedback.data.customerName}</strong> — Mã đơn:{' '}
                    <strong>{feedback.data.bookingCode}</strong> — Ghế:{' '}
                    <strong>{feedback.data.seatLabel}</strong>
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Thời gian ghi nhận: {formatVietnamDateTime(feedback.data.checkedInAt)}
                  </p>
                </div>
              </div>
            )}

            {feedback.kind === 'verify-valid' && (
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-bold">Vé hợp lệ — Sẵn sàng check-in</p>
                  <p className="mt-1">
                    Khách hàng: <strong>{feedback.data.customerName}</strong> — Mã đơn:{' '}
                    <strong>{feedback.data.bookingCode}</strong> — Ghế:{' '}
                    <strong>{feedback.data.seatLabel}</strong>
                  </p>
                </div>
              </div>
            )}

            {feedback.kind === 'verify-invalid' && (
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-bold">Vé không hợp lệ để check-in</p>
                  <p className="mt-1">{feedback.data.reason}</p>
                </div>
              </div>
            )}

            {feedback.kind === 'error' && (
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-bold">Không thể hoàn tất check-in</p>
                  <p className="mt-1">{feedback.message}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Danh sách khán giả theo suất chiếu */}
      <section className="rounded-xl border border-[#E5D2BC] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-[#261305]">Danh sách khán giả theo suất chiếu</h2>
            <span className="inline-flex items-center gap-1 rounded-md bg-[#F2DFCA] px-2.5 py-1 text-xs font-semibold text-[#261305]">
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              Đã soát: {checkedInCount}/{attendees.length}
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C4433]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={attendeeFilter}
              onChange={(e) => setAttendeeFilter(e.target.value)}
              placeholder="Tìm mã đơn, tên, ghế..."
              aria-label="Tìm kiếm khán giả"
              className="h-10 w-full rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] pl-9 pr-3 text-sm text-[#261305] focus:border-[#B85200] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {loadingAttendees ? (
            <p className="py-8 text-center text-sm text-[#5C4433]">Đang tải danh sách khán giả...</p>
          ) : filteredAttendees.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5C4433]">
              Chưa có khán giả nào cho suất chiếu này.
            </p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5D2BC] text-xs font-semibold uppercase text-[#5C4433]">
                  <th className="py-2.5 pr-4">Mã đơn</th>
                  <th className="py-2.5 pr-4">Khách hàng</th>
                  <th className="py-2.5 pr-4">Ghế</th>
                  <th className="py-2.5 pr-4">Trạng thái</th>
                  <th className="py-2.5">Giờ check-in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5D2BC]/60">
                {filteredAttendees.map((item) => {
                  const isCheckedIn = item.checkedInAt !== null || item.ticketStatus === 'used';
                  return (
                    <tr key={item.ticketId} className="hover:bg-[#FFF9F3]">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#261305]">
                        {item.bookingCode}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[#261305]">{item.customerName}</div>
                        <div className="text-xs text-[#5C4433]">{item.customerEmail}</div>
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#261305]">
                        {item.seatLabel}{' '}
                        <span className="text-xs font-normal text-[#5C4433]">({item.seatType})</span>
                      </td>
                      <td className="py-3 pr-4">
                        {isCheckedIn ? (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-700/30 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Đã check-in
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-[#D7C4B0] bg-[#FFF9F3] px-2 py-0.5 text-xs font-medium text-[#5C4433]">
                            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Chưa check-in
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-xs text-[#5C4433]">
                        {item.checkedInAt ? formatVietnamDateTime(item.checkedInAt) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
