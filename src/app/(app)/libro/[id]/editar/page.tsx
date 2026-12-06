import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { entryInput } from '@/domain/ledger';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEntry, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { AppHeader } from '../../../app-header';
import { EntryEditForm } from './entry-edit-form';

export const metadata: Metadata = { title: 'Editar movimiento · Alfolí' };

export default async function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  // Only the treasurer corrects the book; an entry that is not in the church is not found.
  if (!current.church || current.church.role !== 'TREASURER') redirect('/libro');
  const db = getDb();
  const userId = current.user.id;
  const entry = await getEntry(db, userId, id);
  // A reconciled entry is not edited or deleted: it is only reversed (story 36).
  if (!entry || entry.reconciliationId) redirect('/libro');

  const [funds, ministries, lineItems, members] = await Promise.all([
    listFunds(db, userId),
    listMinistries(db, userId),
    listLineItems(db, userId),
    listMembers(db, userId),
  ]);
  // An inactive one is offered only if the entry already has it.
  const options = (items: { id: string; name: string; active: boolean }[], own: string | null) =>
    items.filter((item) => item.active || item.id === own).map(({ id: itemId, name }) => ({ id: itemId, name }));

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Editar movimiento</h1>
        <p className="mt-1 text-muted-foreground">
          Un movimiento pendiente se puede corregir o borrar antes de la conciliación. Queda en la bitácora cómo estaba y cómo quedó.
        </p>
        <EntryEditForm
          entryId={entry.id}
          type={entry.type}
          initial={entryInput(entry)}
          funds={funds.filter((fund) => fund.active || fund.id === entry.fundId).map(({ id: fundId, name, kind }) => ({ id: fundId, name, kind }))}
          ministries={options(ministries, entry.ministryId)}
          lineItems={options(lineItems, entry.lineItemId)}
          members={members.filter((member) => member.active || member.id === entry.memberId)}
        />
      </main>
    </div>
  );
}
