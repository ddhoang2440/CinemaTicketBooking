import { X } from 'lucide-react';
import { useEffect, type FormEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleId: string;
  closeLabel?: string;
  maxWidthClass?: string;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function AdminDrawer({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  closeLabel = 'Đóng',
  maxWidthClass = 'max-w-[520px]',
  onSubmit,
  children,
  footer,
}: AdminDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F2933]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={cn(
          'flex h-full w-full flex-col border-l border-[#E5E7EB] bg-white shadow-2xl',
          maxWidthClass,
        )}
      >
        <div className="flex items-start justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-[#1F2933]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#697586]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="rounded-lg p-1.5 text-[#697586] transition-colors hover:bg-[#F8F9FA] hover:text-[#1F2933]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && (
              <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] bg-[#F8F9FA] px-6 py-4">
                {footer}
              </div>
            )}
          </form>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && (
              <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] bg-[#F8F9FA] px-6 py-4">
                {footer}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
