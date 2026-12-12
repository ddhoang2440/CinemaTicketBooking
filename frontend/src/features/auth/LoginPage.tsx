import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import { AuthCard } from '@/features/auth/AuthCard';
import {
  authInputClass,
  authPrimaryButtonClass,
  FieldError,
  PasswordField,
} from '@/features/auth/AuthFormFields';
import { getProfile, login } from '@/features/auth/authApi';
import { getSafeAuthDestination, getAuthRedirectState } from '@/features/auth/authNavigation';

const loginSchema = z.object({
  email: z.string().trim().email('Nhập địa chỉ email hợp lệ.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
});

type LoginForm = z.infer<typeof loginSchema>;

function getLoginError(error: unknown, email: string): { message: string; verificationEmail?: string } {
  if (error instanceof ApiClientError) {
    if (error.status === 401) {
      return { message: 'Email hoặc mật khẩu không chính xác.' };
    }
    if (error.status === 403 && error.code === 'ACCOUNT_INACTIVE') {
      return {
        message: 'Tài khoản chưa xác thực email. Hãy xác thực email rồi thử đăng nhập lại.',
        verificationEmail: email,
      };
    }
    if (error.status === 429) {
      return { message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.' };
    }
  }
  if (error instanceof TypeError) {
    return { message: 'Không thể kết nối máy chủ. Kiểm tra kết nối mạng rồi thử lại.' };
  }
  return { message: 'Đăng nhập chưa thành công. Vui lòng thử lại sau.' };
}

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { setSessionUser } = useAuth();
  const [requestError, setRequestError] = useState<
    { message: string; verificationEmail?: string } | null
  >(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });
  const redirectState = getAuthRedirectState(location.state);

  const onSubmit = async (input: LoginForm) => {
    setRequestError(null);
    try {
      const loginUser = await login(input);
      setSessionUser(
        {
          ...loginUser,
          fullName: loginUser.email,
        },
      );

      try {
        const profile = await getProfile();
        setSessionUser(profile);
      } catch {
        // Login remains successful; profile can be loaded on the next page.
      }

      const destination = getSafeAuthDestination(location.state);
      navigate(destination.pathname, {
        replace: true,
        ...(destination.state ? { state: destination.state } : {}),
      });
    } catch (error) {
      setRequestError(getLoginError(error, input.email));
    }
  };

  return (
    <section className="mx-auto flex min-h-full w-full max-w-md items-center py-4">
      <AuthCard title="Đăng nhập" description="Đăng nhập để tiếp tục đặt vé và quản lý vé của bạn.">
        <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div>
            <label htmlFor="loginEmail" className="mb-1.5 block text-sm font-semibold text-[#261305]">
              Email <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
            </label>
            <input
              id="loginEmail"
              type="email"
              autoComplete="email"
              required
              placeholder="nguyenvana@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'loginEmail-error' : undefined}
              {...register('email')}
              className={authInputClass}
            />
            <FieldError id="loginEmail-error" message={errors.email?.message} />
          </div>
          <PasswordField
            id="loginPassword"
            label="Mật khẩu"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            registration={register('password')}
            error={errors.password?.message}
            errorId="loginPassword-error"
          />
          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              state={redirectState}
              className="text-sm font-semibold text-[#9A4600] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
            >
              Quên mật khẩu?
            </Link>
          </div>
          {requestError ? (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
              <p>{requestError.message}</p>
              {requestError.verificationEmail ? (
                <Link
                  to="/verify-email"
                  state={{
                    ...(redirectState ?? {}),
                    email: requestError.verificationEmail,
                  }}
                  className="mt-1 inline-block font-semibold text-[#9A4600] underline underline-offset-2"
                >
                  Đi đến xác thực email
                </Link>
              ) : null}
            </div>
          ) : null}
          <button type="submit" disabled={isSubmitting} className={authPrimaryButtonClass}>
            {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm leading-5 text-[#574237]">
          Chưa có tài khoản?{' '}
          <Link
            to="/register"
            state={redirectState}
            className="font-semibold text-[#9A4600] underline underline-offset-2"
          >
            Đăng ký
          </Link>
        </p>
      </AuthCard>
    </section>
  );
}
