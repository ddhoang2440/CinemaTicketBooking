import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Light-theme primitives for the TV4 pages (the shared ErrorState/Button use the dark palette).
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export function Card({
  className,
  children,
  ...rest
}: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn('rounded-xl border border-[#DEC0B1] bg-white p-6', className)} {...rest}>
      {children}
    </section>
  );
}

const TONES = {
  info: { icon: Info, style: 'border-[#F4B057] bg-[#FFF1E4]' },
  error: { icon: AlertTriangle, style: 'border-red-300 bg-red-50 text-red-900' },
  success: { icon: CheckCircle2, style: 'border-green-300 bg-green-50 text-green-900' },
} as const;

export function Notice({
  tone = 'info',
  title,
  children,
  role,
}: {
  tone?: keyof typeof TONES;
  title?: string;
  children?: ReactNode;
  role?: 'alert' | 'status';
}) {
  const { icon: Icon, style } = TONES[tone];
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={cn('flex gap-3 rounded-lg border p-4 text-sm', style)}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="space-y-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div aria-busy="true" aria-label={label} role="status" className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-32 animate-pulse rounded-xl border border-[#DEC0B1] bg-[#F2DFCA]/50"
        />
      ))}
    </div>
  );
}

export function PageHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8 space-y-2">
      <h1 className="text-[32px] font-bold leading-10 text-[#261305]">{title}</h1>
      {subtitle ? <p className="text-sm text-[#261305]/75">{subtitle}</p> : null}
    </div>
  );
}
