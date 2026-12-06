import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { mustAcceptPrivacyNotice, PRIVACY_NOTICE } from '@/domain/privacy';
import { getCurrentChurch } from '@/server/current';
import { getDb } from '@/server/db';
import { acceptedPrivacyVersion } from '@/server/privacy';
import { AcceptForm } from './accept-form';

export const metadata: Metadata = { title: 'Aviso de privacidad · Alfolí' };

export default async function PrivacyPage() {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  const { user, church } = current;
  if (!church) redirect('/');
  const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
  if (!mustAcceptPrivacyNotice(church.role, accepted)) redirect('/');

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">{PRIVACY_NOTICE.title}</h1>
      {PRIVACY_NOTICE.provisional && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          Texto provisional: se reemplazará por el texto legal definitivo.
        </p>
      )}
      {PRIVACY_NOTICE.sections.map((section) => (
        <section key={section.title} className="mt-6">
          <h2 className="text-lg font-semibold">{section.title}</h2>
          <p className="mt-1 text-muted-foreground">{section.body}</p>
        </section>
      ))}
      <AcceptForm />
    </main>
  );
}
