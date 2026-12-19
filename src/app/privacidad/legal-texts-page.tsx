import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { SessionRenewal } from '@/app/(app)/session-renewal';
import { legalSeenToken, missingChurchData } from '@/domain/legal-texts';
import type { CurrentUser } from '@/server/current';
import { getDb } from '@/server/db';
import { LEGAL_SEEN_COOKIE } from '@/server/legal-seen';
import { alfoliContact } from '@/server/legal-contact';
import { readLegalTexts } from '@/server/legal-texts';
import { publicBaseUrl } from '@/server/public-url';
import { acceptLegalTextsAction, legalTextsUnderstoodAction } from './actions';
import { legalCardsOf } from './legal-cards';
import { LegalTextsForm } from './legal-texts-form';

export async function LegalTextsPage({ user }: { user: CurrentUser }) {
  const view = await readLegalTexts(getDb(), user.id);
  const seen = (await cookies()).get(LEGAL_SEEN_COOKIE)?.value === legalSeenToken(user.id);
  const mode = view.role === 'PASTOR' ? 'understood' : 'accept';
  if (mode === 'accept' && view.pending.length === 0) redirect('/');
  if (mode === 'understood' && seen) redirect('/');

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <SessionRenewal />
      <LegalTextsForm
        mode={mode}
        role={view.role}
        churchName={view.church.name}
        cards={legalCardsOf(view, alfoliContact(), publicBaseUrl())}
        missingData={missingChurchData(view.church)}
        accept={acceptLegalTextsAction}
        understood={legalTextsUnderstoodAction}
      />
    </main>
  );
}
