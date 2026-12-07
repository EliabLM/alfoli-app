import type { Metadata } from 'next';
import { Landmark } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/current';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Entrar · Alfolí' };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/');

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Landmark aria-hidden="true" className="size-6" />
        </span>
        <h1 className="text-[28px] leading-[34px] font-bold">Alfolí</h1>
      </div>
      <p className="mt-2 text-muted-foreground">Contabilidad de su iglesia</p>
      <LoginForm />
    </main>
  );
}
