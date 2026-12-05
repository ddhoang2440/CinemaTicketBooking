import { cn } from '@/lib/utils/cn';

export interface BrandLogoProps {
  variant?: 'on-dark' | 'on-light';
  size?: 'sm' | 'md';
  className?: string;
  showWordmark?: boolean;
}

/**
 * Canonical reusable CINEMAHUB brand mark + wordmark.
 * Must be used across all Headers, Footers, and Layouts (CINEMAHUB_DESIGN_RULES.md §4).
 */
export function BrandLogo({
  variant = 'on-dark',
  size = 'md',
  className,
  showWordmark = true,
}: BrandLogoProps) {
  const iconSize = size === 'sm' ? 24 : 28;
  const wordmarkColor = variant === 'on-dark' ? 'text-[#FFF9F3]' : 'text-[#261305]';
  const accentColor = variant === 'on-dark' ? '#F4B057' : '#B85200';
  const frameColor = variant === 'on-dark' ? '#FFF9F3' : '#261305';

  return (
    <span className={cn('inline-flex items-center gap-1.5 sm:gap-2.5 select-none shrink-0', className)}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-6 w-6 sm:h-7 sm:w-7"
      >
        <rect x="2" y="5" width="28" height="22" rx="4" stroke={frameColor} strokeWidth="2.2" />
        <path d="M8 5V27M24 5V27" stroke={frameColor} strokeWidth="1.8" />
        <path
          d="M13 11.5L21 16L13 20.5V11.5Z"
          fill={accentColor}
          stroke={accentColor}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            'font-bold tracking-tight whitespace-nowrap',
            size === 'sm' ? 'text-sm sm:text-base' : 'text-[15px] sm:text-lg',
            wordmarkColor,
          )}
        >
          CINEMAHUB
        </span>
      )}
    </span>
  );
}

