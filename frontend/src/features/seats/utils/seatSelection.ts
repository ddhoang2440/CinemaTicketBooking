import type { SeatStateDto } from '@/features/seats/types';

export const MAX_BOOKING_SEATS = 8;

export interface SeatSelectionResult {
  nextSeatIds: string[];
  error: string | null;
}

export function getSeatLabel(seat: Pick<SeatStateDto, 'row' | 'number'>): string {
  return `${seat.row}${seat.number}`;
}

export function getCouplePairMembers(seat: SeatStateDto, allSeats: SeatStateDto[]): SeatStateDto[] {
  if (!seat.couplePairId) return [seat];
  return allSeats
    .filter((candidate) => candidate.couplePairId === seat.couplePairId)
    .sort((a, b) => a.number - b.number);
}

/**
 * Toggles a seat (or full linked couple pair) while enforcing:
 * - Only 'available' seats can be selected
 * - Both halves of a couple pair must be present and 'available'
 * - Maximum 8 physical seats per booking (couple pair counts as 2 physical seats)
 */
export function toggleSeatSelection(
  currentSeatIds: string[],
  targetSeat: SeatStateDto,
  allSeats: SeatStateDto[],
  maxSeats: number = MAX_BOOKING_SEATS,
): SeatSelectionResult {
  if (targetSeat.status !== 'available') {
    return {
      nextSeatIds: currentSeatIds,
      error: `Ghế ${getSeatLabel(targetSeat)} hiện không khả dụng.`,
    };
  }

  const group = getCouplePairMembers(targetSeat, allSeats);
  if (targetSeat.couplePairId && group.length !== 2) {
    return {
      nextSeatIds: currentSeatIds,
      error: `Ghế đôi ${getSeatLabel(targetSeat)} không đủ cặp hợp lệ.`,
    };
  }

  if (group.some((member) => member.status !== 'available')) {
    return {
      nextSeatIds: currentSeatIds,
      error: `Cặp ghế đôi chứa ghế ${getSeatLabel(targetSeat)} hiện không khả dụng trọn cặp.`,
    };
  }

  const groupIds = group.map((member) => member.id);
  const currentSet = new Set(currentSeatIds);
  const isAlreadySelected = groupIds.every((id) => currentSet.has(id));

  if (isAlreadySelected) {
    return {
      nextSeatIds: currentSeatIds.filter((id) => !groupIds.includes(id)),
      error: null,
    };
  }

  const additions = groupIds.filter((id) => !currentSet.has(id));
  if (currentSeatIds.length + additions.length > maxSeats) {
    return {
      nextSeatIds: currentSeatIds,
      error: `Tối đa ${maxSeats} ghế cho mỗi đơn đặt vé.`,
    };
  }

  return {
    nextSeatIds: [...currentSeatIds, ...additions],
    error: null,
  };
}

/**
 * Computes remaining whole seconds strictly from server-confirmed expiresAt UTC timestamp.
 */
export function getRemainingHoldSeconds(expiresAtIso: string, nowMs: number = Date.now()): number {
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createIdempotencyKey(prefix = 'hold'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

