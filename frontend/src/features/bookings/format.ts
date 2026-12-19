/**
 * Display helpers shared by checkout, result and ticket pages.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

const vnd = new Intl.NumberFormat('vi-VN');

export function formatVnd(amount: number): string {
  return `${vnd.format(amount)} ₫`;
}

const TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** `03/12/2026 • 17:15` in cinema local time. */
export function formatShowtime(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: TIME_ZONE,
  });
  const time = date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TIME_ZONE,
  });
  return `${day} • ${time}`;
}

export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? `${error.message} (${code})` : error.message;
  }
  return 'Đã xảy ra lỗi không xác định';
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  initiated: 'Đang chờ thanh toán',
  succeeded: 'Đã thanh toán',
  failed: 'Thanh toán thất bại',
  refund_pending: 'Đang hoàn tiền',
  refunded: 'Đã hoàn tiền',
};
