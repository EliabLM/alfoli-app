import type { Metadata } from 'next';
import { getDb } from '@/server/db';
import { requirePublicFlagOn } from '@/server/page-flags';
import { resetLinkUsable } from '@/server/password-reset';
import { UnusableLink } from '../unusable-link';
import { resetPasswordAction } from './actions';
import { NewPasswordForm } from './new-password-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Clave nueva', referrer: 'no-referrer' };

export default async function NewPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  await requirePublicFlagOn('password-reset');
  const { token } = await params;
  if (!(await resetLinkUsable(getDb(), token, new Date()))) return <UnusableLink />;
  return <NewPasswordForm token={token} action={resetPasswordAction} />;
}
