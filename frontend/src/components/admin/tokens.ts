/**
 * Shared Admin Design System tokens & utility class constants.
 * Neutral-first commercial SaaS palette for CinemaHub Admin/Operations.
 */
export const ADMIN_COLORS = {
  canvas: '#F8F9FA',
  surface: '#FFFFFF',
  sidebar: '#20252B',
  sidebarActive: '#343B43',
  textPrimary: '#1F2933',
  textSecondary: '#697586',
  border: '#E5E7EB',
  accent: '#A65D42',
  accentHover: '#8F4F37',
} as const;

export const ADMIN_FIELD_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2933] placeholder:text-[#697586] focus:border-[#A65D42] focus:outline-none focus:ring-2 focus:ring-[#A65D42]/20 disabled:bg-[#F8F9FA] disabled:text-[#697586]';

export const ADMIN_BTN_PRIMARY_CLASS =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#A65D42] px-4 text-sm font-medium text-white transition-colors hover:bg-[#8F4F37] focus:outline-none focus:ring-2 focus:ring-[#A65D42]/40 disabled:cursor-not-allowed disabled:opacity-60';

export const ADMIN_BTN_SECONDARY_CLASS =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 text-sm font-medium text-[#1F2933] transition-colors hover:bg-[#F8F9FA] focus:outline-none focus:ring-2 focus:ring-[#A65D42]/20 disabled:cursor-not-allowed disabled:opacity-60';

export const ADMIN_BTN_COMPACT_CLASS =
  'inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 text-xs font-medium text-[#1F2933] transition-colors hover:bg-[#F8F9FA] focus:outline-none focus:ring-2 focus:ring-[#A65D42]/20 2xl:px-2.5';

