import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, KeyRound, LogOut, Ticket, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import { getAuthRedirectState } from '@/features/auth/authNavigation';
import { authInputClass, authPrimaryButtonClass, FieldError } from '@/features/auth/AuthFormFields';
import {
  getProfile,
  logout,
  requestPasswordReset,
  updateProfile,
  type UserProfile,
} from '@/features/auth/authApi';
import { PageContainer } from '@/components/common/PageContainer';

const profileSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên.').max(100, 'Họ và tên quá dài.'),
});

type ProfileForm = z.infer<typeof profileSchema>;

export function ProfilePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setSessionUser } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [passwordResetMessage, setPasswordResetMessage] = useState('');
  const [passwordResetError, setPasswordResetError] = useState('');
  const [isRequestingPasswordReset, setIsRequestingPasswordReset] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: { fullName: '' } });

  const loadProfile = useCallback(() => {
    setLoadError('');
    void getProfile()
      .then((result) => {
        setProfile(result);
        reset({ fullName: result.fullName });
        setSessionUser(result);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiClientError && error.status === 401) {
          navigate('/login', {
            replace: true,
            state: getAuthRedirectState(location.state),
          });
          return;
        }
        setLoadError('Không thể tải hồ sơ. Vui lòng thử lại.');
      });
  }, [location.state, navigate, reset, setSessionUser]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const onSubmit = async ({ fullName }: ProfileForm) => {
    setRequestError('');
    setSuccessMessage('');
    try {
      const updated = await updateProfile({ fullName: fullName.trim() });
      setProfile(updated);
      reset({ fullName: updated.fullName });
      setSessionUser(updated);
      setSuccessMessage('Thông tin cá nhân đã được cập nhật.');
    } catch (error) {
      setRequestError(
        error instanceof ApiClientError && error.status === 401
          ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
          : 'Không thể cập nhật hồ sơ. Thông tin bạn nhập vẫn được giữ lại.',
      );
    }
  };

  const onCancel = () => {
    if (!profile) return;
    reset({ fullName: profile.fullName });
    setRequestError('');
    setSuccessMessage('');
  };

  const onRequestPasswordReset = async () => {
    if (!profile) return;
    setPasswordResetMessage('');
    setPasswordResetError('');
    setIsRequestingPasswordReset(true);
    try {
      await requestPasswordReset(profile.email);
      setPasswordResetMessage(
        'Nếu tài khoản hợp lệ, liên kết đặt lại mật khẩu sẽ được gửi đến email của bạn.',
      );
    } catch (error) {
      setPasswordResetError(
        error instanceof ApiClientError && error.status === 429
          ? 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng đợi rồi thử lại.'
          : error instanceof TypeError
            ? 'Không thể kết nối máy chủ. Kiểm tra kết nối mạng rồi thử lại.'
            : 'Chưa thể gửi liên kết đặt lại mật khẩu. Vui lòng thử lại sau.',
      );
    } finally {
      setIsRequestingPasswordReset(false);
    }
  };

  const onLogout = async () => {
    setLoggingOut(true);
    setRequestError('');
    try {
      await logout();
      setSessionUser(null, null);
      navigate('/login', { replace: true });
    } catch {
      setRequestError('Không thể đăng xuất. Vui lòng thử lại.');
      setLoggingOut(false);
    }
  };

  if (loadError) {
    return (
      <PageContainer className="py-10 sm:py-14">
        <div role="alert" className="mx-auto max-w-2xl rounded-xl border border-[#DEC0B1] bg-white p-6 text-center sm:p-8">
          <h1 className="text-xl font-bold text-[#261305]">Không thể tải hồ sơ</h1>
          <p className="mt-2 text-sm text-[#574237]">{loadError}</p>
          <button
            type="button"
            onClick={loadProfile}
            className="mt-5 h-11 rounded-lg border border-[#DEC0B1] px-5 text-sm font-semibold text-[#261305] hover:bg-[#F8F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
          >
            Thử lại
          </button>
        </div>
      </PageContainer>
    );
  }

  if (!profile) {
    return (
      <PageContainer className="py-10 sm:py-14">
        <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 text-sm text-[#574237]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#DEC0B1] border-t-[#B85200]" />
          <span>Đang tải hồ sơ…</span>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="max-w-[1280px] py-8 sm:py-10">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        <aside
          aria-label="Menu tài khoản"
          className="space-y-1 rounded-xl border border-[#DEC0B1] bg-white p-3 lg:col-span-3"
        >
          <Link
            to="/profile"
            aria-current="page"
            className="flex min-h-11 items-center gap-3 rounded-lg bg-[#FFF2E2] px-3.5 py-2.5 text-sm font-bold text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
          >
            <UserRound size={20} aria-hidden="true" />
            <span>Hồ sơ cá nhân</span>
          </Link>
          <Link
            to="/my-tickets"
            className="flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm text-[#574237] transition-colors hover:bg-[#F8F3ED] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
          >
            <Ticket size={20} aria-hidden="true" />
            <span>Vé của tôi</span>
          </Link>
          <a
            href="#account-security"
            className="flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm text-[#574237] transition-colors hover:bg-[#F8F3ED] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
          >
            <KeyRound size={20} aria-hidden="true" />
            <span>Đổi mật khẩu</span>
          </a>
          <div className="my-2 border-t border-[#DEC0B1]/70" />
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm text-[#574237] transition-colors hover:bg-[#F8F3ED] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut size={20} aria-hidden="true" />
            <span>{loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
          </button>
        </aside>

        <section className="space-y-6 lg:col-span-9">
          <header>
            <h1 className="text-[28px] font-bold leading-9 tracking-tight text-[#261305] sm:text-[32px] sm:leading-10">
              Hồ sơ cá nhân
            </h1>
            <p className="mt-1 text-sm leading-5 text-[#574237]">
              Quản lý thông tin tài khoản CINEMAHUB của bạn.
            </p>
          </header>

          <form
            className="space-y-5 rounded-xl border border-[#DEC0B1] bg-white p-5 sm:p-6"
            onSubmit={handleSubmit(onSubmit)}
            noValidate
          >
            <h2 className="text-xl font-bold leading-7 text-[#261305]">Thông tin cá nhân</h2>
            <div>
              <label htmlFor="profileFullName" className="mb-1.5 block text-sm font-semibold text-[#261305]">
                Họ và tên <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
              </label>
              <input
                id="profileFullName"
                type="text"
                autoComplete="name"
                required
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? 'profileFullName-error' : undefined}
                {...register('fullName')}
                className={authInputClass}
              />
              <FieldError id="profileFullName-error" message={errors.fullName?.message} />
            </div>
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2.5">
                <label htmlFor="profileEmail" className="text-sm font-semibold text-[#261305]">Email</label>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF2E2] px-2.5 py-0.5 text-xs font-medium text-[#574237]">
                  {profile.isVerified ? (
                    <CheckCircle2 size={14} aria-hidden="true" />
                  ) : (
                    <AlertCircle size={14} aria-hidden="true" />
                  )}
                  {profile.isVerified ? 'Đã xác thực' : 'Chưa xác thực'}
                </span>
              </div>
              <input
                id="profileEmail"
                type="email"
                autoComplete="email"
                readOnly
                value={profile.email}
                className={`${authInputClass} cursor-not-allowed bg-[#F8F3ED] text-[#574237]`}
              />
              <p className="mt-1.5 text-xs leading-4 text-[#574237]">
                Email dùng để đăng nhập và nhận thông tin vé.
              </p>
            </div>
            {requestError ? (
              <p role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                {requestError}
              </p>
            ) : null}
            {successMessage ? (
              <p role="status" className="flex items-center gap-2 rounded-xl bg-[#FFF2E2] px-4 py-2.5 text-sm text-[#261305]">
                <CheckCircle2 size={18} className="shrink-0 text-[#9A4600]" aria-hidden="true" />
                {successMessage}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={isSubmitting || !isDirty}
                className={`${authPrimaryButtonClass} w-full px-6 sm:w-auto`}
              >
                {isSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}
              </button>
              <button
                type="button"
                onClick={onCancel}
                disabled={!isDirty || isSubmitting}
                className="h-11 w-full rounded-lg border border-[#DEC0B1] bg-white px-5 text-sm font-semibold text-[#261305] transition-colors hover:bg-[#F8F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                Hủy thay đổi
              </button>
            </div>
          </form>

          <div
            id="account-security"
            className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#DEC0B1] bg-white p-5 sm:flex-row sm:items-center sm:p-6"
          >
            <div>
              <h2 className="text-xl font-bold leading-7 text-[#261305]">Bảo mật tài khoản</h2>
              <p className="mt-1 text-sm leading-5 text-[#574237]">
                Gửi liên kết đặt lại mật khẩu đến {profile.email}.
              </p>
              {passwordResetError ? (
                <p role="alert" className="mt-3 rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                  {passwordResetError}
                </p>
              ) : null}
              {passwordResetMessage ? (
                <p role="status" className="mt-3 rounded-xl bg-[#FFF2E2] px-4 py-2.5 text-sm text-[#261305]">
                  {passwordResetMessage}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onRequestPasswordReset}
              disabled={isRequestingPasswordReset}
              className="h-11 w-full rounded-lg border border-[#DEC0B1] px-5 text-sm font-semibold text-[#261305] transition-colors hover:bg-[#F8F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {isRequestingPasswordReset ? 'Đang gửi…' : 'Gửi liên kết đặt lại mật khẩu'}
            </button>
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
