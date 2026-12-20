import { redirect } from 'next/navigation';
import { BrandMark } from '@/components/brand-mark';
import { PASSWORD_CHANGED } from '@/domain/password-reset';
import { getCurrentUser } from '@/server/current';
import { ForgotPasswordLink } from './forgot-password-link';
import { LoginForm } from './login-form';
import { SignupOffer } from './signup-offer';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ clave?: string | string[] }> }) {
  if (await getCurrentUser()) redirect('/');
  const { clave } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <div className="flex items-center gap-3">
        <BrandMark className="size-11 rounded-[11px]" />
        <h1 className="text-[28px] leading-[34px] font-bold">Alfolí</h1>
      </div>
      <p className="mt-2 text-muted-foreground">Contabilidad para su iglesia</p>
      <LoginForm notice={clave === 'nueva' ? PASSWORD_CHANGED : undefined} />
      <ForgotPasswordLink />
      <SignupOffer />
    </main>
  );
}
