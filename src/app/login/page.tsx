import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/current';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Entrar · Alfolí' };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/');

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Alfolí</h1>
      <p className="mt-1 text-muted-foreground">Contabilidad de tu iglesia</p>
      <LoginForm />
    </main>
  );
}
