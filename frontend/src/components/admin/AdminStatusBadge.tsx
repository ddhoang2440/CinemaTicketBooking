import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type AdminBadgeTone = 'neutral' | 'success' | 'warning' | 'info' | 'danger';

const TONE_CLASSES: Record<AdminBadgeTone, string> = {
  neutral: 'border-slate-200 bg-slate-50 text-slate-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  info: 'border-sky-200 bg-sky-50 text-sky-700',
  danger: 'border-red-200 bg-red-50 text-red-700',
};

export interface AdminStatusBadgeProps {
  tone?: AdminBadgeTone;
  children: ReactNode;
  className?: string;
}

export function AdminStatusBadge({
  tone = 'neutral',
  children,
  className,
}: AdminStatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

