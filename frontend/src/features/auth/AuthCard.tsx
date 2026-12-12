import type { ReactNode } from 'react';

export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-md rounded-xl border border-[#DEC0B1] bg-white p-5 sm:p-8">
      <header className="mb-6">
        <h1 className="text-[28px] font-bold leading-9 tracking-tight text-[#261305] sm:text-[32px] sm:leading-10">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-5 text-[#574237]">{description}</p>
      </header>
      {children}
    </section>
  );
}
