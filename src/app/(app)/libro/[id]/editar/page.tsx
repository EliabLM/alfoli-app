import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { entryInput } from '@/domain/ledger';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEntry, listFunds, listLineItems, listMembers, listMinistries, listMoneyAccounts } from '@/server/treasury';
import { EntryEditForm } from './entry-edit-form';

export const metadata: Metadata = { title: 'Editar movimiento' };

export default async function EditEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ volver?: string }>;
}) {
  const { id } = await params;
  const fromCount = (await searchParams).volver === 'conciliacion';
  const current = await requireAppAccess();
  if (!current.church || current.church.role !== 'TREASURER') redirect('/libro');
  const db = getDb();
  const userId = current.user.id;
  const entry = await getEntry(db, userId, id);
  if (!entry || entry.reconciliationId) redirect('/libro');

  const [funds, ministries, lineItems, members, accounts] = await Promise.all([
    listFunds(db, userId),
    listMinistries(db, userId),
    listLineItems(db, userId),
    listMembers(db, userId),
    listMoneyAccounts(db, userId, { withoutEntryId: entry.id }),
  ]);
  const own = funds.find((fund) => fund.id === entry.fundId);
  const returnTo = fromCount ? '/conciliacion' : own && own.kind !== 'GENERAL' ? `/fondos/${own.id}` : '/libro';
  const options = (items: { id: string; name: string; active: boolean }[], own: string | null) =>
    items.filter((item) => item.active || item.id === own).map(({ id: itemId, name }) => ({ id: itemId, name }));

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-4 pb-12 md:px-8 md:pt-7">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Editar movimiento</h1>
        <p className="text-sm text-muted-foreground">
          Un movimiento pendiente se puede corregir o borrar antes de la conciliación. Queda en la bitácora cómo estaba y cómo quedó.
        </p>
      </div>
      <EntryEditForm
        entryId={entry.id}
        returnTo={returnTo}
        type={entry.type}
        initial={entryInput(entry)}
        funds={funds.filter((fund) => fund.active || fund.id === entry.fundId).map(({ id: fundId, name, kind }) => ({ id: fundId, name, kind }))}
        accounts={accounts}
        ministries={options(ministries, entry.ministryId)}
        lineItems={options(lineItems.filter((item) => item.type === 'PAYMENT' || item.id === entry.lineItemId), entry.lineItemId)}
        members={members}
      />
    </main>
  );
}
