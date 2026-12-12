import { Link2, Lock, X } from 'lucide-react';
import { useMemo } from 'react';
import type { SeatStateDto } from '@/features/seats/types';
import { getSeatLabel } from '@/features/seats/utils/seatSelection';
import { cn } from '@/lib/utils/cn';

export interface SeatMapGridProps {
  seats: SeatStateDto[];
  selectedSeatIds: string[];
  disabled?: boolean;
  onToggleSeat: (seat: SeatStateDto) => void;
}

type RenderUnit =
  | { kind: 'single'; seat: SeatStateDto }
  | { kind: 'couple'; pairId: string; members: SeatStateDto[] };

function getUnitStatus(members: SeatStateDto[]): SeatStateDto['status'] {
  if (members.some((m) => m.status === 'sold')) return 'sold';
  if (members.some((m) => m.status === 'held')) return 'held';
  if (members.some((m) => m.status === 'unavailable')) return 'unavailable';
  return 'available';
}

export function SeatMapGrid({
  seats,
  selectedSeatIds,
  disabled = false,
  onToggleSeat,
}: SeatMapGridProps) {
  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);

  const rows = useMemo(() => {
    const byRow = new Map<string, SeatStateDto[]>();
    for (const seat of seats) {
      const list = byRow.get(seat.row) ?? [];
      list.push(seat);
      byRow.set(seat.row, list);
    }

    return Array.from(byRow.entries())
      .sort(([rowA], [rowB]) => rowA.localeCompare(rowB))
      .map(([rowLabel, rowSeats]) => {
        const sorted = [...rowSeats].sort((a, b) => a.number - b.number);
        const units: RenderUnit[] = [];
        const consumedPairIds = new Set<string>();

        for (const seat of sorted) {
          if (seat.couplePairId) {
            if (consumedPairIds.has(seat.couplePairId)) continue;
            consumedPairIds.add(seat.couplePairId);
            const members = sorted.filter((s) => s.couplePairId === seat.couplePairId);
            units.push({ kind: 'couple', pairId: seat.couplePairId, members });
          } else {
            units.push({ kind: 'single', seat });
          }
        }

        return { rowLabel, units };
      });
  }, [seats]);

  return (
    <div className="rounded-xl border border-[#D7C4B0] bg-white p-4 sm:p-6">
      {/* Screen Bar */}
      <div className="mb-6 flex flex-col items-center">
        <div className="h-2 w-full max-w-md rounded-full bg-[#261305]" aria-hidden="true" />
        <span className="mt-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#5C4433]">
          MÀN HÌNH
        </span>
      </div>

      {/* Scrollable Seat Grid */}
      <div className="overflow-x-auto pb-2">
        <div
          role="group"
          aria-label="Sơ đồ ghế phòng chiếu"
          className="mx-auto flex min-w-[540px] max-w-2xl flex-col gap-2.5"
        >
          {rows.map(({ rowLabel, units }) => (
            <div key={rowLabel} className="flex items-center justify-between gap-3">
              <span
                aria-hidden="true"
                className="w-6 shrink-0 text-center text-xs font-bold text-[#5C4433]"
              >
                {rowLabel}
              </span>

              <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5">
                {units.map((unit) => {
                  const members = unit.kind === 'single' ? [unit.seat] : unit.members;
                  const primarySeat = members[0]!;
                  const status = getUnitStatus(members);
                  const isSelected = members.every((m) => selectedSet.has(m.id));
                  const isBlocked = disabled || status !== 'available';
                  const label =
                    unit.kind === 'single'
                      ? getSeatLabel(primarySeat)
                      : members.map(getSeatLabel).join('-');
                  const statusLabel =
                    status === 'sold'
                      ? 'Đã bán'
                      : status === 'held'
                        ? 'Đang giữ'
                        : status === 'unavailable'
                          ? 'Không khả dụng'
                          : isSelected
                            ? 'Đang chọn'
                            : 'Trống';
                  const typeLabel =
                    primarySeat.type === 'couple'
                      ? 'Ghế đôi'
                      : primarySeat.type === 'vip'
                        ? 'Ghế VIP'
                        : 'Ghế thường';

                  return (
                    <button
                      key={unit.kind === 'single' ? primarySeat.id : unit.pairId}
                      type="button"
                      disabled={isBlocked}
                      aria-disabled={isBlocked}
                      aria-pressed={isSelected}
                      aria-label={`${typeLabel} ${label}, ${statusLabel}`}
                      onClick={() => onToggleSeat(primarySeat)}
                      className={cn(
                        'inline-flex h-9 items-center justify-center gap-1 rounded-md border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-1',
                        unit.kind === 'couple' ? 'min-w-[84px] px-2' : 'w-10',
                        status === 'sold'
                          ? 'cursor-not-allowed border-[#D7C4B0] bg-[#E5D8C9] text-[#574237]'
                          : status === 'held'
                            ? 'cursor-not-allowed border-dashed border-[#9A4600] bg-[#FFF2E2] text-[#9A4600]'
                            : status === 'unavailable'
                              ? 'cursor-not-allowed border-[#D7C4B0] bg-[#E5D8C9]/60 text-[#574237]/75'
                              : isSelected
                                ? 'border-2 border-[#261305] bg-[#B85200] text-[#FFF9F3]'
                                : primarySeat.type === 'vip'
                                  ? 'border-[#D56301] bg-[#FFF9F3] text-[#261305] ring-1 ring-[#F4B057] hover:bg-[#FFF2E2]'
                                  : 'border-[#8B7265] bg-white text-[#261305] hover:border-[#B85200] hover:bg-[#FFF2E2]',
                      )}
                    >
                      {status === 'held' && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                      {(status === 'sold' || status === 'unavailable') && (
                        <X className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      {status === 'available' && unit.kind === 'couple' && (
                        <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="w-6 shrink-0 text-center text-xs font-bold text-[#5C4433]"
              >
                {rowLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div
        aria-label="Chú giải trạng thái ghế"
        className="mt-6 flex flex-wrap items-center justify-center gap-4 border-t border-[#E5D2BC] pt-4 text-xs text-[#261305]"
      >
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border border-[#8B7265] bg-white" />
          <span>Ghế trống</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border border-[#D56301] bg-[#FFF9F3] ring-1 ring-[#F4B057]" />
          <span>Ghế VIP</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-6 items-center justify-center rounded border border-[#8B7265] bg-white">
            <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Ghế đôi</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border-2 border-[#261305] bg-[#B85200]" />
          <span>Đang chọn</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-dashed border-[#9A4600] bg-[#FFF2E2] text-[#9A4600]">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Đang giữ</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[#D7C4B0] bg-[#E5D8C9] text-[#574237]">
            <X className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Đã bán / Không khả dụng</span>
        </div>
      </div>
    </div>
  );
}

