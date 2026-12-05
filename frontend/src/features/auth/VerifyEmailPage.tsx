import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Info, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { ApiClientError } from '@/lib/api/client';
import {
  authInputClass,
  authPrimaryButtonClass,
  authSecondaryButtonClass,
  FieldError,
} from '@/features/auth/AuthFormFields';
import { resendVerificationEmail, verifyEmail } from '@/features/auth/authApi';
import { getAuthRedirectState } from '@/features/auth/authNavigation';

const verificationSchema = z.object({
  verificationCode: z.string().regex(/^\d{6}$/, 'Mã xác thực phải gồm đúng 6 chữ số.'),
});
const emailSchema = z.string().trim().email('Nhập địa chỉ email hợp lệ.');

type VerificationForm = z.infer<typeof verificationSchema>;

function getEmailFromState(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('email' in state)) return '';
  return typeof state.email === 'string' ? state.email : '';
}

function getVerificationError(error: unknown): string {
  if (error instanceof ApiClientError && error.status === 429) {
    return 'Bạn đã thử xác thực quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.';
  }
  if (error instanceof ApiClientError && error.status === 400) {
    return 'Mã xác thực không hợp lệ hoặc đã hết hạn. Hãy kiểm tra email và thử lại.';
  }
  if (error instanceof TypeError) {
    return 'Không thể kết nối máy chủ. Kiểm tra kết nối mạng rồi thử lại.';
  }
  return 'Không thể xác thực email lúc này. Vui lòng thử lại sau.';
}

export function VerifyEmailPage() {
  const location = useLocation();
  const [requestError, setRequestError] = useState('');
  const [verified, setVerified] = useState(false);
  const [resendEmail, setResendEmail] = useState(() => getEmailFromState(location.state));
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');
  const [isResending, setIsResending] = useState(false);
  const redirectState = getAuthRedirectState(location.state);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerificationForm>({ resolver: zodResolver(verificationSchema) });

  const onSubmit = async ({ verificationCode }: VerificationForm) => {
    setRequestError('');
    try {
      await verifyEmail(verificationCode);
      setVerified(true);
    } catch (error) {
      setRequestError(getVerificationError(error));
    }
  };

  const onResend = async () => {
    setResendMessage('');
    setResendError('');
    const parsedEmail = emailSchema.safeParse(resendEmail);
    if (!parsedEmail.success) {
      setResendError(parsedEmail.error.issues[0]?.message ?? 'Nhập địa chỉ email hợp lệ.');
      return;
    }

    setIsResending(true);
    try {
      await resendVerificationEmail(parsedEmail.data);
      setResendMessage(
        'Nếu tài khoản cần xác thực tồn tại, mã mới sẽ được gửi đến email đó. Mã cũ sẽ không còn hiệu lực.',
      );
    } catch (error) {
      setResendError(
        error instanceof ApiClientError && error.status === 429
          ? 'Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng đợi rồi thử lại.'
          : error instanceof TypeError
            ? 'Không thể kết nối máy chủ. Kiểm tra mạng rồi thử lại.'
            : 'Chưa thể gửi email lúc này. Vui lòng thử lại sau.',
      );
    } finally {
      setIsResending(false);
    }
  };

  return (
    <section className="mx-auto flex min-h-full w-full max-w-md items-center py-4">
      <div className="w-full rounded-xl border border-[#DEC0B1] bg-white p-5 sm:p-8">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full border border-[#F4B057] bg-[#FFF2E2] text-[#9A4600]">
          {verified ? <CheckCircle2 size={28} aria-hidden="true" /> : <Mail size={28} aria-hidden="true" />}
        </div>
        <h1 className="text-center text-[28px] font-bold leading-9 tracking-tight text-[#261305] sm:text-[32px] sm:leading-10">
          {verified ? 'Email đã xác thực' : 'Xác thực email'}
        </h1>
        <p className="mb-6 mt-3 text-center text-sm leading-5 text-[#574237]">
          {verified
            ? 'Tài khoản đã được kích hoạt. Hãy đăng nhập để tiếp tục.'
            : 'Chúng tôi đã gửi hướng dẫn xác thực đến email bạn đăng ký.'}
        </p>
        {verified ? (
          <p role="status" className="mb-5 flex items-center gap-2 rounded-xl bg-[#FFF2E2] px-4 py-3 text-sm text-[#261305]">
            <CheckCircle2 size={18} className="shrink-0 text-[#9A4600]" aria-hidden="true" />
            Xác thực thành công.
          </p>
        ) : (
          <>
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-[#DEC0B1] bg-[#FFF9F3] p-4">
              <Info size={20} className="mt-0.5 shrink-0 text-[#9A4600]" aria-hidden="true" />
              <p className="text-sm leading-5 text-[#261305]">
                Kiểm tra hộp thư đến hoặc thư mục Spam. Nhập mã gồm 6 chữ số trong email.
              </p>
            </div>
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div>
                <label htmlFor="verificationCode" className="mb-1.5 block text-sm font-semibold text-[#261305]">
                  Mã xác thực <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
                </label>
                <input
                  id="verificationCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={6}
                  placeholder="Nhập mã 6 chữ số"
                  aria-invalid={Boolean(errors.verificationCode)}
                  aria-describedby={errors.verificationCode ? 'verificationCode-error' : undefined}
                  {...register('verificationCode')}
                  className={`${authInputClass} text-center text-lg tracking-[0.3em]`}
                />
                <FieldError id="verificationCode-error" message={errors.verificationCode?.message} />
              </div>
              {requestError ? (
                <p role="alert" className="rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                  {requestError}
                </p>
              ) : null}
              <button type="submit" disabled={isSubmitting} className={authPrimaryButtonClass}>
                {isSubmitting ? 'Đang xác thực…' : 'Xác thực email'}
              </button>
            </form>
          </>
        )}
        {verified ? (
          <Link to="/login" state={redirectState} className={authPrimaryButtonClass}>
            Quay lại đăng nhập
          </Link>
        ) : (
          <>
            <Link
              to="/login"
              state={redirectState}
              className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-lg border border-[#DEC0B1] bg-white px-4 text-sm font-semibold text-[#261305] transition-colors hover:bg-[#F8F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301]"
            >
              Quay lại đăng nhập
            </Link>
            <div className="mt-5 border-t border-[#DEC0B1] pt-5">
              <label htmlFor="resendVerificationEmail" className="mb-1.5 block text-sm font-semibold text-[#261305]">
                Email đăng ký
              </label>
              <input
                id="resendVerificationEmail"
                type="email"
                autoComplete="email"
                value={resendEmail}
                onChange={(event) => setResendEmail(event.target.value)}
                className={authInputClass}
              />
              {resendError ? (
                <p role="alert" className="mt-2 rounded-lg border border-[#BA1A1A]/40 bg-[#FFEEEE] p-3 text-sm text-[#261305]">
                  {resendError}
                </p>
              ) : null}
              {resendMessage ? (
                <p role="status" className="mt-2 rounded-lg bg-[#FFF2E2] p-3 text-sm text-[#261305]">
                  {resendMessage}
                </p>
              ) : null}
              <button
                type="button"
                disabled={isResending}
                onClick={onResend}
                className={`${authSecondaryButtonClass} mt-3`}
              >
                {isResending ? 'Đang gửi…' : 'Gửi lại email xác thực'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
