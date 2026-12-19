import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { acceptLegalTextsAction, legalTextsUnderstoodAction } from '@/app/privacidad/actions';
import { legalCardsOf } from '@/app/privacidad/legal-cards';
import { LegalTextsForm } from '@/app/privacidad/legal-texts-form';
import { missingChurchData } from '@/domain/legal-texts';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { alfoliContact } from '@/server/legal-contact';
import { readLegalTexts } from '@/server/legal-texts';
import { publicBaseUrl } from '@/server/public-url';
import { requireFlagOn } from '@/server/page-flags';

export const metadata: Metadata = { title: 'Textos legales' };

export default async function LegalTextsReadPage() {
  await requireFlagOn('legal-texts');
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const view = await readLegalTexts(getDb(), current.user.id);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6 sm:py-8">
      <LegalTextsForm
        mode="read"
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
