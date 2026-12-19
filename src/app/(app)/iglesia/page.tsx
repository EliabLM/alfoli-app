import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { exportFileName } from '@/domain/church-export';
import { localDate, longDayLabel } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEnabledFlags, requireFlagOn } from '@/server/page-flags';
import { getChurchDetails } from '@/server/treasury';
import { ExcelExportCard } from '../excel-export-card';
import { saveChurchDetailsAction } from './actions';
import { ChurchDetailsView } from './church-details-view';

export const metadata: Metadata = { title: 'Datos de la iglesia' };

export default async function ChurchDetailsPage() {
  await requireFlagOn('church-details');
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { details, activeSince } = await getChurchDetails(getDb(), current.user.id);
  const exportEnabled = (await getEnabledFlags()).has('excel-export');

  return (
    <main className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <ChurchDetailsView
        details={details}
        activeSince={longDayLabel(localDate(activeSince))}
        canWrite={current.church.role === 'TREASURER'}
        save={saveChurchDetailsAction}
      />
      {exportEnabled && <ExcelExportCard fileName={exportFileName(current.church.name, localDate(new Date()))} />}
    </main>
  );
}
