import { cn } from '@/lib/utils/cn';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#261305]';

export const primaryButton = cn(
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#B85200] px-5 text-sm font-bold text-[#FFF9F3] transition-colors hover:bg-[#9A4400] disabled:cursor-not-allowed disabled:opacity-50',
  FOCUS,
);

export const secondaryButton = cn(
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#DEC0B1] bg-white px-5 text-sm font-semibold text-[#261305] transition-colors hover:bg-[#FFF1E4] disabled:cursor-not-allowed disabled:opacity-50',
  FOCUS,
);

export const inputClass = cn(
  'h-11 w-full rounded-lg border border-[#DEC0B1] bg-white px-3 text-sm text-[#261305] read-only:bg-[#FFF1E4] disabled:opacity-60',
  FOCUS,
);

