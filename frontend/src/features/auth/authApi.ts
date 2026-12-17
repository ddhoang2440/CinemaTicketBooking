import type { UserRole } from '@cinema/shared-types';
import { apiFetch, ApiClientError } from '@/lib/api/client';
import { tokenStorage } from '@/lib/auth/tokenStorage';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface UserProfile extends AuthUser {
  fullName: string;
  isVerified: boolean;
  cinemaId: string | null;
}

interface LoginResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

interface RefreshResponse {
  accessToken: string;
  expiresInSeconds: number;
}

export async function register(input: {
  email: string;
  password: string;
  fullName: string;
}): Promise<void> {
  await apiFetch<{ id: string; email: string; status: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyEmail(verificationCode: string): Promise<void> {
  await apiFetch<{ message: string }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ verificationCode }),
  });
}

export async function resendVerificationEmail(email: string): Promise<void> {
  await apiFetch<{ message: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function requestPasswordReset(email: string): Promise<void> {
  await apiFetch<{ message: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPassword(input: { token: string; password: string }): Promise<void> {
  await apiFetch<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function login(input: { email: string; password: string }): Promise<AuthUser> {
  const { data } = await apiFetch<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  tokenStorage.setAccessToken(data.accessToken);
  return data.user;
}

export async function loginWithGoogle(idToken: string): Promise<AuthUser> {
  const { data } = await apiFetch<LoginResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
  tokenStorage.setAccessToken(data.accessToken);
  return data.user;
}

async function refreshAccessToken(): Promise<void> {
  const { data } = await apiFetch<RefreshResponse>('/auth/refresh', { method: 'POST' });
  tokenStorage.setAccessToken(data.accessToken);
}

async function withAuthenticatedRequest<T>(request: () => Promise<T>): Promise<T> {
  if (!tokenStorage.getAccessToken()) {
    await refreshAccessToken();
  }

  try {
    return await request();
  } catch (error) {
    if (!(error instanceof ApiClientError) || error.status !== 401) {
      throw error;
    }

    tokenStorage.clearAccessToken();
    await refreshAccessToken();
    return request();
  }
}

export function getProfile(): Promise<UserProfile> {
  return withAuthenticatedRequest(async () => {
    const { data } = await apiFetch<{ user: UserProfile }>('/users/me');
    return data.user;
  });
}

export function updateProfile(input: { fullName: string }): Promise<UserProfile> {
  return withAuthenticatedRequest(async () => {
    const { data } = await apiFetch<UserProfile>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data;
  });
}

export async function logout(): Promise<void> {
  await apiFetch<{ message: string }>('/auth/logout', { method: 'POST' });
  tokenStorage.clearAccessToken();
}
