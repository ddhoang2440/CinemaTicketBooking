import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { LoadingState } from '@/components/feedback/LoadingState';
import { useAuth } from '@/lib/auth/useAuth';

/**
 * Member-only route guard (D-08 revised): redirects to login, passing the internal return path in
 * navigation state (`state.returnTo`) like the auth feature does.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isRestoringSession } = useAuth();
  const location = useLocation();
  if (isRestoringSession) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
        <LoadingState message="Đang khôi phục phiên đăng nhập..." />
      </div>
    );
  }
  if (!isAuthenticated) {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ returnTo }} replace />;
  }
  return <>{children}</>;
}
