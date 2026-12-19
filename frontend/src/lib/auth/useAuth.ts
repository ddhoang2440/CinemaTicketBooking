import { createContext, useContext } from 'react';
import type { UserRole } from '@cinema/shared-types';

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
  isRestoringSession?: boolean;
  setSessionUser: (user: AuthUser | null, accessToken?: string | null) => void;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      user: null,
      isAuthenticated: false,
      isRestoringSession: false,
      setSessionUser: () => {},
      logout: () => {},
    };
  }
  return ctx;
}

