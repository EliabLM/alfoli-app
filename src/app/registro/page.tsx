import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/current';
import { alfoliContact } from '@/server/legal-contact';
import { requirePublicFlagOn } from '@/server/page-flags';
import { registerChurchAction } from './actions';
import { RegisterForm } from './register-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Registrar una iglesia' };

export default async function RegisterPage() {
  await requirePublicFlagOn('church-signup');
  if (await getCurrentUser()) redirect('/');

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <RegisterForm action={registerChurchAction} alfoli={alfoliContact()} />
    </main>
  );
}
