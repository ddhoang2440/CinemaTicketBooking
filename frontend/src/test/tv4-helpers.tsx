import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthProvider } from '@/lib/auth/AuthContext';
import type { AuthUser } from '@/lib/auth/useAuth';

/**
 * Test helpers for the TV4 pages: providers, a location probe and a table-driven fetch mock.
 * Owner: TV4 (Nguyễn Huy Hoàng)
 */

export const testUser: AuthUser = {
  id: 'u-1',
  fullName: 'Nguyễn Văn A',
  email: 'a@cinema.vn',
  role: 'customer',
};

function LocationProbe() {
  const location = useLocation();
  const state = location.state as { returnTo?: string } | null;
  return (
    <div data-testid="location">
      {`${location.pathname}${location.search}`}
      {state?.returnTo ? ` returnTo=${state.returnTo}` : ''}
    </div>
  );
}

export function renderPage(
  element: ReactElement,
  options: { path: string; url: string; user?: AuthUser | null },
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider initialUser={options.user === undefined ? testUser : options.user}>
        <MemoryRouter initialEntries={[options.url]}>
          <Routes>
            <Route path={options.path} element={element} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

export interface MockCall {
  method: string;
  url: string;
  headers: Headers;
  body: unknown;
}
export type MockReply = {
  status?: number;
  data?: unknown;
  error?: { code: string; message: string };
};
type Handler = MockReply | ((call: MockCall) => MockReply);

/** Routes `${METHOD} ${url-suffix}` to a reply; unknown requests answer 404. */
export function mockFetch(routes: Record<string, Handler>) {
  const calls: MockCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const call: MockCall = {
      method,
      url,
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const key = Object.keys(routes).find((k) => {
      const [m, suffix] = k.split(' ');
      return m === method && url.split('?')[0]?.endsWith(suffix as string);
    });
    const route = key ? routes[key] : undefined;
    const reply: MockReply = typeof route === 'function' ? route(call) : (route ?? { status: 404 });
    const status = reply.status ?? 200;
    const body = reply.error
      ? { error: reply.error, meta: { requestId: 'r' } }
      : { data: reply.data, meta: { requestId: 'r' } };
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}
