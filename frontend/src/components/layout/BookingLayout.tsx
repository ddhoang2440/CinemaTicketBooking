import { ArrowLeft, Clock3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Footer } from '@/components/layout/Footer';
import { cn } from '@/lib/utils/cn';

export type BookingStep = 'seats' | 'checkout' | 'result';

export interface BookingLayoutProps {
  currentStep?: BookingStep;
  holdCountdownText?: string;
  backTo?: string;
  children?: ReactNode;
}

const STEPS: Array<{ key: BookingStep; label: string }> = [
  { key: 'seats', label: '1. Chọn ghế' },
  { key: 'checkout', label: '2. Thanh toán' },
  { key: 'result', label: '3. Vé điện tử' },
];

/**
 * Shared layout for TV3 Seat Selection & TV4 Checkout / Booking Result.
 * Keeps customer focused on the 5-minute seat hold window while preserving brand identity.
 */
export function BookingLayout({
  currentStep = 'seats',
  holdCountdownText,
  backTo = '/showtimes',
  children,
}: BookingLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFF9F3] text-[#261305]">
      <header className="sticky top-0 z-50 w-full border-b border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]"
            >
              <BrandLogo variant="on-dark" />
            </Link>
            <Link
              to={backTo}
              className="hidden items-center gap-1 text-xs font-medium text-[#FFF9F3]/80 hover:text-[#F4B057] sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quay lại</span>
            </Link>
          </div>

          <ol aria-label="Tiến trình đặt vé" className="hidden items-center gap-4 text-xs sm:text-sm md:flex">
            {STEPS.map((step) => {
              const active = step.key === currentStep;
              return (
                <li
                  key={step.key}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'whitespace-nowrap border-b-2 py-1',
                    active
                      ? 'border-[#F4B057] font-semibold text-[#FFF9F3]'
                      : 'border-transparent text-[#FFF9F3]/65',
                  )}
                >
                  {step.label}
                </li>
              );
            })}
          </ol>

          <div className="flex items-center gap-2">
            {holdCountdownText && (
              <div
                aria-label="Thời gian giữ ghế còn lại"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F4B057]/50 bg-[#371E0B] px-3 text-xs font-semibold text-[#F4B057]"
              >
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{holdCountdownText}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children ?? <Outlet />}
      </main>

      <Footer compact />
    </div>
  );
}

