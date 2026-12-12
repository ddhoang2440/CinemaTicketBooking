import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth/useAuth';

/**
 * Member-only route guard (D-08 revised): redirects to login, passing the internal return path in
 * navigation state (`state.returnTo`) like the auth feature does.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ returnTo }} replace />;
  }
  return <>{children}</>;
}
