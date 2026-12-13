import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { loadClosedAction, loadReconciliationAction } from './actions';
import { ClosedList } from './closed-list';
import { loadClosed } from './load-closed';
import { loadMeeting } from './load-meeting';
import { ReconciliationView } from './reconciliation-view';

export const metadata: Metadata = { title: 'Conciliación' };

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const db = getDb();
  const userId = current.user.id;
  const query = queryFromPage(await searchParams);
  const [meeting, closed, funds, ministries, lineItems, members] = await Promise.all([
    loadMeeting(userId),
    loadClosed(userId, { query }),
    canWrite ? listFunds(db, userId) : [],
    canWrite ? listMinistries(db, userId, { activeOnly: true }) : [],
    canWrite ? listLineItems(db, userId, { activeOnly: true }) : [],
    canWrite ? listMembers(db, userId) : [],
  ]);
  const today = localDate(new Date());
  const options = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));

  return (
    <ReconciliationView
      initial={meeting}
      canWrite={canWrite}
      funds={funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }))}
      ministries={options(ministries)}
      lineItems={options(lineItems.filter((item) => item.type === 'PAYMENT'))}
      members={members}
      today={today}
      load={loadReconciliationAction}
    >
      <ClosedList today={today} initial={closed} load={loadClosedAction} />
    </ReconciliationView>
  );
}
