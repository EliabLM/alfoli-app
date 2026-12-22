import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { requireFlagOn } from '@/server/page-flags';
import { listFunds, listMembers, listMoneyAccounts } from '@/server/treasury';
import { UnsentList } from '../offline/unsent-list';

export const metadata: Metadata = { title: 'Sin enviar' };

export default async function UnsentPage() {
  await requireFlagOn('offline-mode');
  const { user, church } = await requireAppAccess();
  if (church?.role !== 'TREASURER') notFound();
  const db = getDb();
  const [funds, accounts, members] = await Promise.all([listFunds(db, user.id), listMoneyAccounts(db, user.id), listMembers(db, user.id)]);
  return (
    <UnsentList
      funds={funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }))}
      accounts={accounts}
      members={members}
    />
  );
}
