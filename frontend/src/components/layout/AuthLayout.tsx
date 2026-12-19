import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';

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
      <Header />

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">{children ?? <Outlet />}</div>
      </main>

      <Footer />
    </div>
  );
}

