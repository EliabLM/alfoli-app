import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { reconciliationName } from '@/domain/reconciliation';
import { dayLabel, localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getLedger, getReconciliations, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { loadLedgerAction } from '../actions';
import { LedgerView } from '../ledger-view';

export const metadata: Metadata = { title: 'Libro' };

/** The book (Libro) of the Design; the screen is ../ledger-view.tsx. */
export default async function LedgerPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const db = getDb();
  const userId = current.user.id;
  const [book, funds, reconciliations, ministries, lineItems, members] = await Promise.all([
    getLedger(db, userId),
    listFunds(db, userId),
    getReconciliations(db, userId),
    listMinistries(db, userId, { activeOnly: true }),
    listLineItems(db, userId, { activeOnly: true }),
    // Only the treasurer records. All of them: a deactivated member is not offered, but the form says it is deactivated.
    canWrite ? listMembers(db, userId) : Promise.resolve([]),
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
          ? `Última conciliación: ${reconciliationName(last)}, cerrada el ${dayLabel(localDate(last.closedAt ?? last.openedAt))}.`
          : 'Todavía no hay conciliaciones.'
      }
      canWrite={canWrite}
      initialBook={book}
      funds={activeFunds}
      ministries={options(ministries)}
      // An expense takes a payment; a transfer is not one.
      lineItems={options(lineItems.filter((item) => item.type === 'PAYMENT'))}
      members={members}
      today={today}
      incomeDate={reconciliations.incomeDate}
      load={loadLedgerAction}
    />
  );
}
