import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SessionRenewal } from '@/app/(app)/session-renewal';
import { Alert } from '@/components/ui/alert';
import { mustAcceptPrivacyNotice, PRIVACY_NOTICE } from '@/domain/privacy';
import { getCurrentChurch } from '@/server/current';
import { getDb } from '@/server/db';
import { flags } from '@/server/flags';
import { acceptedPrivacyVersion } from '@/server/privacy';
import { AcceptForm } from './accept-form';
import { LegalTextsPage } from './legal-texts-page';

export const metadata: Metadata = { title: 'Aviso de privacidad' };

export default async function PrivacyPage() {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  const { user, church } = current;
  if (!church) redirect('/');
  if ((await flags.enabledFor(getDb(), church.id)).has('legal-texts')) return <LegalTextsPage user={user} />;
  const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
  if (!mustAcceptPrivacyNotice(church.role, accepted)) redirect('/');

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <SessionRenewal />
      <h1 className="text-[28px] leading-[34px] font-semibold">{PRIVACY_NOTICE.title}</h1>
      {PRIVACY_NOTICE.provisional && (
        <Alert variant="warning" className="mt-3">
          Texto provisional: se reemplazará por el texto legal definitivo.
        </Alert>
      )}
      {PRIVACY_NOTICE.sections.map((section) => (
        <section key={section.title} className="mt-6">
          <h2 className="text-xl leading-[26px] font-semibold">{section.title}</h2>
          <p className="mt-1 leading-6 text-muted-foreground">{section.body}</p>
        </section>
      ))}
      <AcceptForm />
    </main>
  );
}
