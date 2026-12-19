import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { dayLabel, localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getReconciliations, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { loadLedgerAction } from '../actions';
import { LedgerView } from '../ledger-view';
import { loadBook } from '../load-book';
import { printLedgerAction } from '../print-action';

export const metadata: Metadata = { title: 'Libro' };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const query = queryFromPage(await searchParams);
  const db = getDb();
  const userId = current.user.id;
  const [book, funds, reconciliations, ministries, lineItems, members, enabled] = await Promise.all([
    loadBook(userId, { query }),
    listFunds(db, userId),
    getReconciliations(db, userId),
    listMinistries(db, userId, { activeOnly: true }),
    listLineItems(db, userId, { activeOnly: true }),
    canWrite ? listMembers(db, userId) : Promise.resolve([]),
    getEnabledFlags(),
  ]);
  const options = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));
  const today = localDate(new Date());
  const activeFunds = funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }));
  const last = reconciliations.closed[0];
  return (
    <LedgerView
      churchName={current.church.name}
      lastReconciliation={
        last
          ? `Última conciliación: ${last.title}, cerrada el ${dayLabel(localDate(last.closedAt ?? last.openedAt))}.`
          : 'Todavía no hay conciliaciones.'
      }
      canWrite={canWrite}
      initialBook={book}
      funds={activeFunds}
      ministries={options(ministries)}
      lineItems={options(lineItems.filter((item) => item.type === 'PAYMENT'))}
      members={members}
      today={today}
      incomeDate={reconciliations.incomeDate}
      load={loadLedgerAction}
      downloadable={enabled.has('table-download')}
      print={printLedgerAction}
    />
  );
}
