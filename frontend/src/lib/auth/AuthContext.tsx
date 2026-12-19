import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UserRole } from '@cinema/shared-types';
import { API_BASE_URL } from '@/lib/api/client';
import { tokenStorage } from '@/lib/auth/tokenStorage';
import { AuthContext, type AuthContextValue, type AuthUser } from '@/lib/auth/useAuth';

export type { AuthUser, AuthContextValue };

function parseJwtUser(token: string | null): AuthUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    );
    const payload = JSON.parse(json) as {
      sub?: string;
      email?: string;
      fullName?: string;
      role?: UserRole;
      cinemaId?: string | null;
      exp?: number;
    };
    if (!payload.sub) return null;
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return null;
    }
    return {
      id: payload.sub,
      fullName: payload.fullName ?? payload.email ?? 'Thành viên',
      email: payload.email ?? '',
      role: payload.role ?? 'customer',
      cinemaId: payload.cinemaId ?? null,
    };
  } catch {
    return null;
  }
}

let inFlightRefreshPromise: Promise<AuthUser | null> | null = null;

function restoreSessionOnce(): Promise<AuthUser | null> {
  if (inFlightRefreshPromise) return inFlightRefreshPromise;
  inFlightRefreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as { data?: { accessToken?: string } };
      const nextToken = body?.data?.accessToken;
      if (!nextToken) return null;
      const parsed = parseJwtUser(nextToken);
      if (!parsed) return null;
      tokenStorage.setAccessToken(nextToken);
      return parsed;
    })
    .catch(() => null)
    .finally(() => {
      inFlightRefreshPromise = null;
    });
  return inFlightRefreshPromise;
}

export interface AuthProviderProps {
  children: ReactNode;
  initialUser?: AuthUser | null;
}

export function AuthProvider({ children, initialUser }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    if (initialUser !== undefined) return initialUser;
    return parseJwtUser(tokenStorage.getAccessToken());
  });
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(() => {
    if (initialUser !== undefined) return false;
    return tokenStorage.getAccessToken() === null;
  });

  useEffect(() => {
    if (initialUser !== undefined || tokenStorage.getAccessToken() !== null) {
      setIsRestoringSession(false);
      return;
    }
    if (typeof fetch !== 'function') {
      setIsRestoringSession(false);
      return;
    }

    let active = true;
    void restoreSessionOnce().then((restoredUser) => {
      if (!active) return;
      if (restoredUser) {
        setUser(restoredUser);
      }
      setIsRestoringSession(false);
    });

    return () => {
      active = false;
    };
  }, [initialUser]);

  const setSessionUser = useCallback((nextUser: AuthUser | null, accessToken?: string | null) => {
    if (accessToken !== undefined) {
      tokenStorage.setAccessToken(accessToken);
    }
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    tokenStorage.clearAccessToken();
    setUser(null);
    // Best-effort revoke HttpOnly refresh session cookie on core-service
    if (typeof fetch === 'function') {
      void fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isRestoringSession,
      setSessionUser,
      logout,
    }),
    [user, isRestoringSession, setSessionUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
