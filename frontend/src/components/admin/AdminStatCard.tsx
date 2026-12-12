import type { ReactNode } from 'react';

export interface AdminStatCardProps {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
}

export function AdminStatCard({ label, value, hint, icon }: AdminStatCardProps) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white px-5 py-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#697586]">{label}</span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[#1F2933]">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-[#697586]">{hint}</p>}
    </div>
  );
}

