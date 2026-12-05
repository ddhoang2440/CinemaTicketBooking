import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { UserRole } from '@cinema/shared-types';
import { tokenStorage } from '@/lib/auth/tokenStorage';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  cinemaId?: string | null;
}

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  setSessionUser: (user: AuthUser | null, accessToken?: string | null) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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

export interface AuthProviderProps {
  children: ReactNode;
  initialUser?: AuthUser | null;
}

export function AuthProvider({ children, initialUser }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    if (initialUser !== undefined) return initialUser;
    return parseJwtUser(tokenStorage.getAccessToken());
  });

  const setSessionUser = useCallback((nextUser: AuthUser | null, accessToken?: string | null) => {
    if (accessToken !== undefined) {
      tokenStorage.setAccessToken(accessToken);
    }
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    tokenStorage.clearAccessToken();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      setSessionUser,
      logout,
    }),
    [user, setSessionUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      user: null,
      isAuthenticated: false,
      setSessionUser: () => {},
      logout: () => {},
    };
  }
  return ctx;
}

