import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import { AuthCard } from '@/features/auth/AuthCard';
import { authPrimaryButtonClass, PasswordField } from '@/features/auth/AuthFormFields';
import { resetPassword } from '@/features/auth/authApi';

const resetSchema = z
  .object({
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

type ResetForm = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(location.search).get('token') ?? '';
  const [completed, setCompleted] = useState(false);
  const [requestError, setRequestError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({ resolver: zodResolver(resetSchema) });

  const onSubmit = async ({ password }: ResetForm) => {
    setRequestError('');
    try {
      await resetPassword({ token, password });
      setCompleted(true);
      navigate('/reset-password', { replace: true });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 400) {
        setRequestError('Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu một liên kết mới.');
      } else if (error instanceof ApiClientError && error.status === 429) {
        setRequestError('Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng đợi rồi thử lại.');
      } else if (error instanceof TypeError) {
        setRequestError('Không thể kết nối máy chủ. Kiểm tra mạng rồi thử lại.');
      } else {
        setRequestError('Chưa thể đặt lại mật khẩu lúc này. Vui lòng thử lại sau.');
      }
    }
  };

  return (
    <section className="mx-auto flex min-h-full w-full max-w-md items-center py-4">
      <AuthCard
        title={completed ? 'Đã đổi mật khẩu' : 'Đặt lại mật khẩu'}
        description={
          completed
            ? 'Mật khẩu của bạn đã được cập nhật.'
            : 'Tạo mật khẩu mới để tiếp tục sử dụng tài khoản.'
        }
      >
        {completed ? (
          <>
            <p role="status" className="flex items-center gap-2 rounded-xl bg-[#FFF2E2] p-4 text-sm text-[#261305]">
              <CheckCircle2 size={18} aria-hidden="true" />
              Đặt lại mật khẩu thành công. Các phiên đăng nhập khác đã bị đăng xuất.
            </p>
            <Link to="/login" className={`${authPrimaryButtonClass} mt-5`}>
              Đăng nhập
            </Link>
          </>
        ) : !token ? (
          <>
            <p role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
              Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.
            </p>
            <Link to="/forgot-password" className={`${authPrimaryButtonClass} mt-5`}>
              Yêu cầu liên kết mới
            </Link>
          </>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
            <PasswordField
              id="resetPassword"
              label="Mật khẩu mới"
              autoComplete="new-password"
              placeholder="Nhập mật khẩu mới"
              registration={register('password')}
              error={errors.password?.message}
              errorId="resetPassword-error"
              hint="Tối thiểu 12 ký tự, gồm chữ hoa, chữ thường và số."
            />
            <PasswordField
              id="resetPasswordConfirm"
              label="Xác nhận mật khẩu mới"
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu mới"
              registration={register('confirmPassword')}
              error={errors.confirmPassword?.message}
              errorId="resetPasswordConfirm-error"
            />
            {requestError ? (
              <div role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                <p>{requestError}</p>
                <Link
                  to="/forgot-password"
                  className="mt-1 inline-block font-semibold text-[#9A4600] underline underline-offset-2"
                >
                  Yêu cầu liên kết mới
                </Link>
              </div>
            ) : null}
            <button type="submit" disabled={isSubmitting} className={authPrimaryButtonClass}>
              {isSubmitting ? 'Đang cập nhật…' : 'Đặt lại mật khẩu'}
            </button>
          </form>
        )}
      </AuthCard>
    </section>
  );
}
