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
    <div className="py-2">
      {/* Screen Bar */}
      <div className="mb-7 flex flex-col items-center">
        <div className="h-1.5 w-full max-w-lg rounded-full bg-[#DFC9B4]" aria-hidden="true" />
        <span className="mt-2.5 text-xs font-medium uppercase tracking-[0.22em] text-[#5C4433]">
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
          {rows.map(({ rowLabel, units }) => {
            const splitIndex = units.length >= 2 ? Math.ceil(units.length / 2) : -1;
            return (
              <div key={rowLabel} className="flex items-center justify-between gap-3">
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-center text-xs font-semibold text-[#5C4433]"
                >
                  {rowLabel}
                </span>

                <div className="flex flex-1 items-center justify-center gap-1.5">
                  {units.map((unit, unitIndex) => {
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
                          'inline-flex h-9 items-center justify-center gap-1 rounded-md border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-1',
                          unit.kind === 'couple' ? 'min-w-[88px] rounded-full px-3' : 'w-10',
                          splitIndex > 0 && unitIndex === splitIndex ? 'ml-5 sm:ml-7' : '',
                          status === 'sold'
                            ? 'cursor-not-allowed border-[#DFD1C3] bg-[#DFD1C3] text-[#6E594B]'
                            : status === 'held'
                              ? 'cursor-not-allowed border-dashed border-[#D89A52] bg-[#FFF3E3] text-[#B85200]'
                              : status === 'unavailable'
                                ? 'cursor-not-allowed border-[#DFD1C3] bg-[#E5D8C9]/60 text-[#6E594B]/75'
                                : isSelected
                                  ? 'border-[#9A4600] bg-[#B85200] font-semibold text-white shadow-sm'
                                  : primarySeat.type === 'vip'
                                    ? 'border-[#D56301] bg-[#FFFDF9] text-[#261305] hover:bg-[#FFF3E3]'
                                    : 'border-[#C9B39E] bg-white text-[#261305] hover:border-[#B85200] hover:bg-[#FFF3E3]',
                        )}
                      >
                        {status === 'held' && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                        {(status === 'sold' || status === 'unavailable') && (
                          <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {status === 'available' && unit.kind === 'couple' && (
                          <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        {status !== 'sold' && status !== 'held' && status !== 'unavailable' && (
                          <span>{label}</span>
                        )}
                        {unit.kind === 'couple' && (status === 'sold' || status === 'held' || status === 'unavailable') && (
                          <span>{label}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-center text-xs font-semibold text-[#5C4433]"
                >
                  {rowLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div
        aria-label="Chú giải trạng thái ghế"
        className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 pt-2 text-xs text-[#261305]"
      >
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border border-[#C9B39E] bg-white" />
          <span>Ghế trống</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border border-[#D56301] bg-[#FFFDF9]" />
          <span>Ghế VIP</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-4 w-4 rounded border border-[#9A4600] bg-[#B85200]" />
          <span>Ghế đang chọn</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[#DFD1C3] bg-[#DFD1C3] text-[#6E594B]">
            <X className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Ghế đã bán</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-dashed border-[#D89A52] bg-[#FFF3E3] text-[#B85200]">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Ghế đang giữ</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-7 items-center justify-center rounded-full border border-[#C9B39E] bg-white">
            <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span>Ghế đôi</span>
        </div>
      </div>
    </div>
  );
}

