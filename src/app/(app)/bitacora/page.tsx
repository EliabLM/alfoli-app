import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { loadAuditAction } from './actions';
import { AuditView } from './audit-view';
import { loadAudit } from './load-audit';

export const metadata: Metadata = { title: 'Bitácora' };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const book = await loadAudit(current.user.id, { query: queryFromPage(await searchParams) });

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-2 pb-8 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <AuditView churchName={current.church.name} today={localDate(new Date())} initial={book} load={loadAuditAction} />
    </main>
  );
}
