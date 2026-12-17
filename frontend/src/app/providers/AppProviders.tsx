import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { useState, type ReactNode } from 'react';
import { Provider as ReduxProvider } from 'react-redux';
import { store } from '@/app/store';
import { AuthProvider } from '@/lib/auth/AuthContext';

export interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <ReduxProvider store={store}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {googleClientId ? (
            <GoogleOAuthProvider clientId={googleClientId}>{children}</GoogleOAuthProvider>
          ) : (
            children
          )}
        </AuthProvider>
      </QueryClientProvider>
    </ReduxProvider>
  );
}
