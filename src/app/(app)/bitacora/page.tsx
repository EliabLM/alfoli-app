import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listAuditLog } from '@/server/treasury';
import { loadAuditAction } from './actions';
import { AuditView } from './audit-view';
import { toAuditItem } from './items';

export const metadata: Metadata = { title: 'Bitácora · Alfolí' };

/** Bitácora of the Design: who did what and when, newest first. The treasurer and the pastors read it; nobody edits it. */
export default async function AuditPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const page = await listAuditLog(getDb(), current.user.id);
  const today = localDate(new Date());

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-2 pb-8 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <AuditView
        churchName={current.church.name}
        today={today}
        first={{ items: page.rows.map((row) => toAuditItem(row, today)), nextCursor: page.nextCursor }}
        loadMore={loadAuditAction}
      />
    </main>
  );
}
