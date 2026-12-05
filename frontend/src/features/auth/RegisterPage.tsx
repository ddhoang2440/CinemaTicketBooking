import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import { AuthCard } from '@/features/auth/AuthCard';
import {
  authPrimaryButtonClass,
  FieldError,
  authInputClass,
  PasswordField,
} from '@/features/auth/AuthFormFields';
import { register } from '@/features/auth/authApi';
import { getAuthRedirectState } from '@/features/auth/authNavigation';

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ và tên phải có ít nhất 2 ký tự.').max(100, 'Họ và tên quá dài.'),
    email: z.string().trim().email('Nhập địa chỉ email hợp lệ.'),
    password: z
      .string()
      .min(12, 'Mật khẩu phải có ít nhất 12 ký tự.')
      .regex(/[A-Z]/, 'Mật khẩu cần có ít nhất một chữ hoa.')
      .regex(/[a-z]/, 'Mật khẩu cần có ít nhất một chữ thường.')
      .regex(/[0-9]/, 'Mật khẩu cần có ít nhất một chữ số.'),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp.',
  });

type RegisterForm = z.infer<typeof registerSchema>;

function getRegisterError(error: unknown): string {
  if (error instanceof ApiClientError && error.status === 409) {
    return 'Không thể tạo tài khoản với thông tin này. Hãy kiểm tra email hoặc thử đăng nhập.';
  }
  if (error instanceof ApiClientError && error.status === 429) {
    return 'Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.';
  }
  if (error instanceof TypeError) {
    return 'Không thể kết nối máy chủ. Kiểm tra kết nối mạng rồi thử lại.';
  }
  return 'Đăng ký chưa thành công. Vui lòng kiểm tra thông tin và thử lại.';
}

export function RegisterPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [requestError, setRequestError] = useState('');
  const redirectState = getAuthRedirectState(location.state);
  const {
    register: registerField,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values: RegisterForm) => {
    setRequestError('');
    try {
      await register({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
      });
      navigate('/verify-email', {
        state: { ...(redirectState ?? {}), email: values.email.trim().toLowerCase() },
      });
    } catch (error) {
      setRequestError(getRegisterError(error));
    }
  };

  return (
    <section className="mx-auto flex min-h-full w-full max-w-md items-center py-4">
      <AuthCard
        title="Tạo tài khoản"
        description="Đăng ký tài khoản CINEMAHUB để đặt vé và quản lý lịch sử của bạn."
      >
        <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div>
            <label htmlFor="registerFullName" className="mb-1.5 block text-sm font-semibold text-[#261305]">
              Họ và tên <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
            </label>
            <input
              id="registerFullName"
              type="text"
              autoComplete="name"
              required
              placeholder="Nguyễn Văn A"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'registerFullName-error' : undefined}
              {...registerField('fullName')}
              className={authInputClass}
            />
            <FieldError id="registerFullName-error" message={errors.fullName?.message} />
          </div>
          <div>
            <label htmlFor="registerEmail" className="mb-1.5 block text-sm font-semibold text-[#261305]">
              Email <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
            </label>
            <input
              id="registerEmail"
              type="email"
              autoComplete="email"
              required
              placeholder="nguyenvana@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'registerEmail-error' : undefined}
              {...registerField('email')}
              className={authInputClass}
            />
            <FieldError id="registerEmail-error" message={errors.email?.message} />
          </div>
          <PasswordField
            id="registerPassword"
            label="Mật khẩu"
            autoComplete="new-password"
            placeholder="Nhập mật khẩu (tối thiểu 12 ký tự)"
            registration={registerField('password')}
            error={errors.password?.message}
            errorId="registerPassword-error"
            hint="Mật khẩu tối thiểu 12 ký tự."
          />
          <PasswordField
            id="confirmPassword"
            label="Xác nhận mật khẩu"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu"
            registration={registerField('confirmPassword')}
            error={errors.confirmPassword?.message}
            errorId="confirmPassword-error"
          />
          {requestError ? (
            <p role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
              {requestError}
            </p>
          ) : null}
          <button type="submit" disabled={isSubmitting} className={authPrimaryButtonClass}>
            {isSubmitting ? 'Đang tạo tài khoản…' : 'Đăng ký'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm leading-5 text-[#574237]">
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            state={redirectState}
            className="font-semibold text-[#9A4600] underline underline-offset-2"
          >
            Đăng nhập
          </Link>
        </p>
      </AuthCard>
    </section>
  );
}
