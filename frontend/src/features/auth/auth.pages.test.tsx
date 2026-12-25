import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { useAuth } from '@/lib/auth/useAuth';
import { LoginPage } from '@/features/auth/LoginPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { ProfilePage } from '@/features/auth/ProfilePage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage';
import * as authApi from '@/features/auth/authApi';
import { getSafeAuthDestination } from '@/features/auth/authNavigation';

vi.mock('@/features/auth/authApi', () => ({
  getProfile: vi.fn(),
  login: vi.fn(),
  loginWithGoogle: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  requestPasswordReset: vi.fn(),
  resendVerificationEmail: vi.fn(),
  resetPassword: vi.fn(),
  updateProfile: vi.fn(),
  verifyEmail: vi.fn(),
}));

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (response: { credential?: string }) => void }) => (
    <button type="button" onClick={() => onSuccess({ credential: 'mock-google-id-token' })}>
      Continue with Google
    </button>
  ),
}));

const profile = {
  id: 'user-1',
  email: 'person@example.com',
  fullName: 'Nguyen An',
  role: 'customer' as const,
  isVerified: true,
  cinemaId: null,
};

function NavigationState() {
  const location = useLocation();
  return (
    <output data-testid="navigation-state">
      {location.pathname}|{JSON.stringify(location.state)}
    </output>
  );
}

function SessionUser() {
  const { user } = useAuth();
  return <output data-testid="session-user">{user?.fullName ?? 'signed-out'}</output>;
}

describe('Auth and profile pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('validates registration fields before making an API request', async () => {
    render(
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));

    expect(await screen.findByText('Nhập địa chỉ email hợp lệ.')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('registers then continues to email verification with only a safe return context', async () => {
    vi.mocked(authApi.register).mockResolvedValue();
    const bookingState = {
      returnTo: '/booking/seats',
      bookingContext: { movieId: 'movie-1', showtimeId: 'show-1', seatIds: ['seat-1'] },
    };

    render(
      <MemoryRouter initialEntries={[{ pathname: '/register', state: bookingState }]}>
        <RegisterPage />
        <NavigationState />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Nguyen An' } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'an@example.com' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu *', { selector: 'input' }), {
      target: { value: 'Cinema2026Strong' },
    });
    fireEvent.change(screen.getByLabelText(/Xác nhận mật khẩu/), {
      target: { value: 'Cinema2026Strong' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));

    await waitFor(() => {
      expect(authApi.register).toHaveBeenCalledWith({
        fullName: 'Nguyen An',
        email: 'an@example.com',
        password: 'Cinema2026Strong',
      });
    });
    expect(await screen.findByTestId('navigation-state')).toHaveTextContent(
      '/verify-email|{"returnTo":"/booking/seats","bookingContext":{"movieId":"movie-1","showtimeId":"show-1","seatIds":["seat-1"]},"email":"an@example.com"}',
    );
  });

  it('reveals the password and returns to a safe booking path after successful login', async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      id: profile.id,
      email: profile.email,
      role: profile.role,
    });
    vi.mocked(authApi.getProfile).mockResolvedValue(profile);
    const bookingState = {
      returnTo: '/booking/seats',
      bookingContext: { movieId: 'movie-1', showtimeId: 'show-1', seatIds: ['seat-1'] },
    };

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter initialEntries={[{ pathname: '/login', state: bookingState }]}>
          <LoginPage />
          <NavigationState />
          <SessionUser />
        </MemoryRouter>
      </AuthProvider>,
    );

    const password = screen.getByLabelText('Mật khẩu *', { selector: 'input' });
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: profile.email } });
    fireEvent.change(password, { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await waitFor(() => {
      expect(screen.getByTestId('navigation-state')).toHaveTextContent(
        '/booking/seats|{"bookingContext":{"movieId":"movie-1","showtimeId":"show-1","seatIds":["seat-1"]},"refreshAvailability":true}',
      );
    });
    expect(screen.getByTestId('session-user')).toHaveTextContent(profile.fullName);
  });

  it('shows only the outlined Google sign-in option and uses the safe post-login redirect', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-google-client-id');
    vi.mocked(authApi.loginWithGoogle).mockResolvedValue({
      id: profile.id,
      email: profile.email,
      role: profile.role,
    });
    vi.mocked(authApi.getProfile).mockResolvedValue(profile);

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
          <NavigationState />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByText('OR')).toBeInTheDocument();
    expect(screen.queryByText(/Facebook/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    await waitFor(() => {
      expect(authApi.loginWithGoogle).toHaveBeenCalledWith('mock-google-id-token');
    });
    expect(await screen.findByTestId('navigation-state')).toHaveTextContent('/');
  });

  it('rejects external login return URLs', () => {
    expect(getSafeAuthDestination({ returnTo: 'https://evil.example' })).toEqual({
      pathname: '/',
    });
    expect(getSafeAuthDestination({ returnTo: '/profile' })).toEqual({ pathname: '/' });
  });

  it('submits the six-digit verification code and confirms successful verification', async () => {
    vi.mocked(authApi.verifyEmail).mockResolvedValue();

    render(
      <MemoryRouter>
        <VerifyEmailPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Mã xác thực/), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác thực email' }));

    await waitFor(() => {
      expect(authApi.verifyEmail).toHaveBeenCalledWith('123456');
    });
    expect(await screen.findByRole('heading', { name: 'Email đã xác thực' })).toBeInTheDocument();
  });

  it('resends a verification code to the supplied email without exposing account state', async () => {
    vi.mocked(authApi.resendVerificationEmail).mockResolvedValue();

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/verify-email', state: { email: 'an@example.com' } }]}
      >
        <VerifyEmailPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Gửi lại email xác thực' }));
    await waitFor(() => {
      expect(authApi.resendVerificationEmail).toHaveBeenCalledWith('an@example.com');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Nếu tài khoản cần xác thực tồn tại',
    );
  });

  it('requests a password reset and shows a non-enumerating confirmation', async () => {
    vi.mocked(authApi.requestPasswordReset).mockResolvedValue();

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'an@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi liên kết đặt lại' }));

    await waitFor(() => {
      expect(authApi.requestPasswordReset).toHaveBeenCalledWith('an@example.com');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Nếu email thuộc về tài khoản hợp lệ',
    );
  });

  it('sets a new password with the emailed one-time token', async () => {
    vi.mocked(authApi.resetPassword).mockResolvedValue();
    const token = 'a'.repeat(43);

    render(
      <MemoryRouter initialEntries={[`/reset-password?token=${token}`]}>
        <ResetPasswordPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Mật khẩu mới *', { selector: 'input' }), {
      target: { value: 'NewCinemaPass2026' },
    });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới *', { selector: 'input' }), {
      target: { value: 'NewCinemaPass2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));

    await waitFor(() => {
      expect(authApi.resetPassword).toHaveBeenCalledWith({
        token,
        password: 'NewCinemaPass2026',
      });
    });
    expect(await screen.findByRole('heading', { name: 'Đã đổi mật khẩu' })).toBeInTheDocument();
  });

  it('loads the profile and saves the name without exposing unsupported phone fields', async () => {
    vi.mocked(authApi.getProfile).mockResolvedValue(profile);
    vi.mocked(authApi.updateProfile).mockResolvedValue({ ...profile, fullName: 'Nguyen B' });

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByDisplayValue(profile.email)).toBeInTheDocument();
    expect(screen.getByText('Đã xác thực')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Số điện thoại/)).not.toBeInTheDocument();

    const fullName = screen.getByLabelText(/Họ và tên/);
    fireEvent.change(fullName, { target: { value: 'Nguyen B' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(authApi.updateProfile).toHaveBeenCalledWith({ fullName: 'Nguyen B' });
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Thông tin cá nhân đã được cập nhật.',
    );
  });

  it('requests a password reset link from the profile security section', async () => {
    vi.mocked(authApi.getProfile).mockResolvedValue(profile);
    vi.mocked(authApi.requestPasswordReset).mockResolvedValue();

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </AuthProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Gửi liên kết đặt lại mật khẩu' }),
    );

    await waitFor(() => {
      expect(authApi.requestPasswordReset).toHaveBeenCalledWith(profile.email);
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'liên kết đặt lại mật khẩu sẽ được gửi đến email của bạn',
    );
  });

  it('restores saved profile values when edits are cancelled', async () => {
    vi.mocked(authApi.getProfile).mockResolvedValue(profile);

    render(
      <AuthProvider initialUser={null}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </AuthProvider>,
    );

    const fullName = await screen.findByLabelText(/Họ và tên/);
    fireEvent.change(fullName, { target: { value: 'Unsaved name' } });
    const cancelButton = screen.getByRole('button', { name: 'Hủy thay đổi' });
    await waitFor(() => expect(cancelButton).toBeEnabled());
    fireEvent.click(cancelButton);

    await waitFor(() => expect(fullName).toHaveValue(profile.fullName));
    expect(authApi.updateProfile).not.toHaveBeenCalled();
  });
});
