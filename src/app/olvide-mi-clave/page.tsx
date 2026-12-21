import type { Metadata } from 'next';
import { requirePublicFlagOn } from '@/server/page-flags';
import { requestResetAction } from './actions';
import { RequestForm } from './request-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Olvidó su clave' };

export default async function ForgotPasswordPage() {
  await requirePublicFlagOn('password-reset');
  return <RequestForm action={requestResetAction} />;
}
