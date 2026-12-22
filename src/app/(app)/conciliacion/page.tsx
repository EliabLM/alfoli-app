import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getMinutes } from '@/server/treasury';
import { KeepClosedCopy } from '../offline/keep-copy';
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
  const userId = current.user.id;
  const query = queryFromPage(await searchParams);
  const [meeting, closed, enabled] = await Promise.all([loadMeeting(userId), loadClosed(userId, { query }), getEnabledFlags()]);
  const keeping = enabled.has('offline-mode') && !query;
  const last = keeping ? closed.page.rows[0] : undefined;
  const minutes = last ? await getMinutes(getDb(), userId, last.id) : null;

  return (
    <ReconciliationView initial={meeting} canWrite={canWrite} load={loadReconciliationAction}>
      {keeping && <KeepClosedCopy closed={closed} minutes={minutes} />}
      <ClosedList today={localDate(new Date())} initial={closed} load={loadClosedAction} />
    </ReconciliationView>
  );
}
