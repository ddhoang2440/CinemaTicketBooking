import type { ShowtimeState, SubtitleType } from '@/features/showtimes/types';

export const CINEMA_TIMEZONE = 'Asia/Ho_Chi_Minh';

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`;
}

export function formatShowtimeTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: CINEMA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatShowtimeDate(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return '--/--/----';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: CINEMA_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function getHoChiMinhDateKey(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CINEMA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export interface DatePillOption {
  dateKey: string;
  weekdayLabel: string;
  shortDateLabel: string;
}

export function generateUpcomingDates(days = 7, baseDate = new Date()): DatePillOption[] {
  const results: DatePillOption[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const d = new Date(baseDate.getTime() + offset * 24 * 60 * 60 * 1000);
    const dateKey = getHoChiMinhDateKey(d);
    const weekdayLabel = new Intl.DateTimeFormat('vi-VN', {
      timeZone: CINEMA_TIMEZONE,
      weekday: 'short',
    }).format(d);
    const shortDateLabel = new Intl.DateTimeFormat('vi-VN', {
      timeZone: CINEMA_TIMEZONE,
      day: '2-digit',
      month: '2-digit',
    }).format(d);
    results.push({ dateKey, weekdayLabel, shortDateLabel });
  }
  return results;
}

export function formatSubtitleLabel(subtitleType: SubtitleType | null | undefined): string | null {
  switch (subtitleType) {
    case 'subtitled':
      return 'Phụ đề';
    case 'dubbed':
      return 'Lồng tiếng';
    case 'original':
      return 'Nguyên bản';
    default:
      return null;
  }
}

export function formatShowtimeStateLabel(state: ShowtimeState): string {
  switch (state) {
    case 'draft':
      return 'Chưa mở bán';
    case 'on_sale':
      return 'Đang mở bán';
    case 'sales_paused':
      return 'Tạm dừng bán';
    case 'started':
      return 'Đã bắt đầu';
    case 'completed':
      return 'Đã kết thúc';
    case 'cancelled':
      return 'Đã hủy';
  }
}

export const VALID_SHOWTIME_TRANSITIONS: Record<ShowtimeState, readonly ShowtimeState[]> = {
  draft: ['on_sale', 'cancelled'],
  on_sale: ['sales_paused', 'started', 'cancelled'],
  sales_paused: ['on_sale', 'started', 'cancelled'],
  started: ['completed'],
  completed: [],
  cancelled: [],
};

