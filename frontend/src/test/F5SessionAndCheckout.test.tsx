import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSafeAuthDestination } from '@/features/auth/authNavigation';
import { RequireAuth } from '@/features/bookings/RequireAuth';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { tokenStorage } from '@/lib/auth/tokenStorage';
import { useAuth } from '@/lib/auth/useAuth';

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

function Probe() {
  const { user, isAuthenticated, isRestoringSession } = useAuth();
  if (isRestoringSession) return <div data-testid="state">restoring</div>;
  return (
    <div data-testid="state">{isAuthenticated ? `authed:${user?.email}` : 'guest'}</div>
  );
}

describe('F5 session restoration & checkout return safety', () => {
  afterEach(() => {
    tokenStorage.clearAccessToken();
    vi.restoreAllMocks();
  });

  it('restores in-memory session from HttpOnly /auth/refresh cookie without using localStorage', async () => {
    const token = makeJwt({
      sub: 'user-1',
      email: 'f5@cinema.local',
      fullName: 'F5 User',
      role: 'customer',
      exp: Math.floor(Date.now() / 1000) + 900,
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { accessToken: token, expiresInSeconds: 900 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/booking/checkout?holdId=hold-123']}>
          <Routes>
            <Route
              path="/booking/checkout"
              element={
                <RequireAuth>
                  <Probe />
                </RequireAuth>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('state')).toHaveTextContent('authed:f5@cinema.local');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/refresh'),
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    expect(window.localStorage.length).toBe(0);
  });

  it('allows safe booking checkout return paths while rejecting non-booking or external paths', () => {
    expect(getSafeAuthDestination({ returnTo: '/booking/checkout?holdId=abc-123' })).toEqual({
      pathname: '/booking/checkout?holdId=abc-123',
    });
    expect(getSafeAuthDestination({ returnTo: '/profile' })).toEqual({ pathname: '/' });
    expect(getSafeAuthDestination({ returnTo: '//evil.example/booking/checkout' })).toEqual({
      pathname: '/',
    });
  });
});

