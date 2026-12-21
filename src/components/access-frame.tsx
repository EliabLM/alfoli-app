import type { ReactNode } from 'react';
import { BrandMark } from './brand-mark';

export function AccessFrame({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <div className="flex items-center gap-3">
        <BrandMark className="size-11 rounded-[11px]" />
        <span className="font-serif text-[28px] leading-[34px] font-bold">Alfolí</span>
      </div>
      <h1 className="mt-8 text-xl leading-7 font-semibold">{title}</h1>
      {text && <p className="mt-2 text-muted-foreground">{text}</p>}
      {children}
    </main>
  );
}
