import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Footer } from '@/components/layout/Footer';

export interface AuthLayoutProps {
  children?: ReactNode;
}

/**
 * Shared layout for TV1 authentication flows (Login, Register, Verify Email, Forgot/Reset Password).
 * Uses canonical BrandLogo & Espresso/Cream tokens without full customer search/nav distractions.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFF9F3] text-[#261305]">
      <header className="sticky top-0 z-50 w-full border-b border-[#4A2B13] bg-[#261305] text-[#FFF9F3]">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]"
          >
            <BrandLogo variant="on-dark" />
          </Link>
          <Link
            to="/"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#FFF9F3]/35 px-3 text-sm font-medium text-[#FFF9F3] transition-colors hover:bg-[#FFF9F3] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4B057]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">{children ?? <Outlet />}</div>
      </main>

      <Footer compact />
    </div>
  );
}

