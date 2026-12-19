import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

export const authInputClass =
  'block h-11 w-full rounded-lg border border-[#DEC0B1] bg-white px-3.5 text-sm text-[#261305] placeholder:text-[#574237]/70 transition-colors focus:border-[#D56301] focus:outline-none focus:ring-1 focus:ring-[#D56301] aria-invalid:border-[#BA1A1A] aria-invalid:focus:border-[#BA1A1A]';

export const authPrimaryButtonClass =
  'inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] transition-colors hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

export const authSecondaryButtonClass =
  'inline-flex h-11 w-full items-center justify-center rounded-lg border border-[#DEC0B1] bg-white px-4 text-sm font-semibold text-[#261305] transition-colors hover:bg-[#F8F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D56301] disabled:cursor-not-allowed disabled:opacity-50';

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="mt-1.5 text-sm text-[#BA1A1A]">
      {message}
    </p>
  ) : null;
}

export function PasswordField({
  id,
  label,
  registration,
  error,
  errorId,
  autoComplete,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  registration: UseFormRegisterReturn;
  error?: string;
  errorId: string;
  autoComplete: 'current-password' | 'new-password';
  placeholder: string;
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#261305]">
        {label} <span aria-hidden="true" className="text-[#BA1A1A]">*</span>
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? `${id}-hint` : undefined}
          {...registration}
          className={`${authInputClass} pr-12`}
        />
        <button
          type="button"
          aria-label={visible ? `Ẩn ${label.toLocaleLowerCase('vi')}` : `Hiện ${label.toLocaleLowerCase('vi')}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-lg text-[#574237] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D56301]"
        >
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs leading-4 text-[#574237]">
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId} message={error} />
    </div>
  );
}
