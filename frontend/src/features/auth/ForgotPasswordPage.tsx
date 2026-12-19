import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import { AuthCard } from '@/features/auth/AuthCard';
import { authInputClass, authPrimaryButtonClass, FieldError } from '@/features/auth/AuthFormFields';
import { requestPasswordReset } from '@/features/auth/authApi';
import { getAuthRedirectState } from '@/features/auth/authNavigation';

const emailSchema = z.object({
  email: z.string().trim().email('Nhập địa chỉ email hợp lệ.'),
});

type EmailForm = z.infer<typeof emailSchema>;

export function ForgotPasswordPage() {
  const location = useLocation();
  const redirectState = getAuthRedirectState(location.state);
  const [submitted, setSubmitted] = useState(false);
  const [requestError, setRequestError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EmailForm>({ resolver: zodResolver(emailSchema) });

  const onSubmit = async ({ email }: EmailForm) => {
    setRequestError('');
    try {
      await requestPasswordReset(email);
      setSubmitted(true);
    } catch (error) {
      setRequestError(
        error instanceof ApiClientError && error.status === 429
          ? 'Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng đợi rồi thử lại.'
          : error instanceof TypeError
            ? 'Không thể kết nối máy chủ. Kiểm tra mạng rồi thử lại.'
            : 'Chưa thể gửi yêu cầu lúc này. Vui lòng thử lại sau.',
      );
    }
  };

  return (
    <section className="mx-auto flex min-h-full w-full max-w-md items-center py-4">
      <AuthCard
        title={submitted ? 'Kiểm tra email' : 'Quên mật khẩu'}
        description="Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu."
      >
        {submitted ? (
          <>
            <p role="status" className="rounded-xl bg-[#FFF2E2] p-4 text-sm leading-5 text-[#261305]">
              Nếu email thuộc về tài khoản hợp lệ, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư.
              Hãy kiểm tra cả thư mục Spam.
            </p>
            <Link to="/login" state={redirectState} className={`${authPrimaryButtonClass} mt-5`}>
              Quay lại đăng nhập
            </Link>
          </>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div>
              <label htmlFor="forgotPasswordEmail" className="mb-1.5 block text-sm font-semibold text-[#261305]">
                Email
              </label>
              <input
                id="forgotPasswordEmail"
                type="email"
                autoComplete="email"
                required
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'forgotPasswordEmail-error' : undefined}
                {...register('email')}
                className={authInputClass}
              />
              <FieldError id="forgotPasswordEmail-error" message={errors.email?.message} />
            </div>
            {requestError ? (
              <p role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                {requestError}
              </p>
            ) : null}
            <button type="submit" disabled={isSubmitting} className={authPrimaryButtonClass}>
              {isSubmitting ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
            </button>
            <p className="text-center text-sm text-[#574237]">
              <Link
                to="/login"
                state={redirectState}
                className="font-semibold text-[#9A4600] underline underline-offset-2"
              >
                Quay lại đăng nhập
              </Link>
            </p>
          </form>
        )}
      </AuthCard>
    </section>
  );
}
