import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { cn } from '@/lib/utils/cn';

export interface AdminTableShellProps {
  containerRef?: RefObject<HTMLDivElement | null>;
  loading: boolean;
  isRefreshing?: boolean;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription?: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  itemCount: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  desktopTable: ReactNode;
  mobileCards: ReactNode;
}

export function AdminTableShell({
  containerRef,
  loading,
  isRefreshing = false,
  isEmpty,
  emptyTitle,
  emptyDescription,
  page,
  pageSize,
  total,
  totalPages,
  itemCount,
  itemLabel = 'mục',
  onPageChange,
  desktopTable,
  mobileCards,
}: AdminTableShellProps) {
  if (loading) {
    return (
      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
        <div className="divide-y divide-[#E5E7EB]">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-8 animate-pulse rounded bg-[#E5E7EB]" />
                <div className="space-y-2">
                  <div className="h-4 w-44 animate-pulse rounded bg-[#E5E7EB]" />
                  <div className="h-3 w-28 animate-pulse rounded bg-[#F1F3F5]" />
                </div>
              </div>
              <div className="hidden h-4 w-32 animate-pulse rounded bg-[#E5E7EB] md:block" />
              <div className="hidden h-4 w-24 animate-pulse rounded bg-[#E5E7EB] md:block" />
              <div className="h-7 w-20 animate-pulse rounded bg-[#E5E7EB]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="rounded-xl border border-[#E5E7EB] bg-white px-6 py-14 text-center">
        <p className="text-sm font-medium text-[#1F2933]">{emptyTitle}</p>
        {emptyDescription && <p className="mt-1 text-xs text-[#697586]">{emptyDescription}</p>}
      </div>
    );
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total || itemCount);

  return (
    <div
      ref={containerRef}
      className={cn(
        'rounded-xl border border-[#E5E7EB] bg-white transition-opacity duration-150',
        isRefreshing && 'opacity-65',
      )}
    >
      <div className="hidden overflow-x-auto md:block">{desktopTable}</div>
      <div className="divide-y divide-[#E5E7EB] md:hidden">{mobileCards}</div>

      <div className="flex flex-col items-center justify-between gap-3 border-t border-[#E5E7EB] px-4 py-3 text-xs text-[#697586] sm:flex-row">
        <p>
          Hiển thị{' '}
          <span className="font-medium text-[#1F2933]">
            {startItem}–{endItem}
          </span>{' '}
          trong tổng số <span className="font-medium text-[#1F2933]">{total}</span> {itemLabel}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 font-medium text-[#1F2933] transition-colors hover:bg-[#F8F9FA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trước</span>
          </button>

          <span className="px-2 font-medium text-[#1F2933]">
            Trang {page} / {Math.max(1, totalPages)}
          </span>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 font-medium text-[#1F2933] transition-colors hover:bg-[#F8F9FA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>Sau</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

