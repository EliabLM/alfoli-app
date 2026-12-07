import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import { ledgerByDay, type Channel } from '@/domain/ledger';
import { formatPesos } from '@/domain/money';
import { fortnightName } from '@/domain/reconciliation';
import { dayLabel, localDate } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getLedger, getReconciliations, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { Balances } from './balances';
import { EntriesByDay, EntriesTable } from './entries';
import { RecordButtons, RecordEntryProvider, RecordFirstButton } from './record-entry';
import { ChannelTransferForm, FundTransferForm } from './transfer-forms';

export const metadata: Metadata = { title: 'Libro · Alfolí' };

const CHANNEL_LABEL: Record<Channel, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

/**
 * The book (Libro) of the Design: the balances, then the entries the most
 * recent first, as a list by day on a phone and a table on a desktop. The
 * treasurer records from here; a pastor only reads.
 */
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
  const empty = book.rows.length === 0;
  const page = (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5 md:gap-1">
          <span className="text-[13px] text-muted-foreground md:hidden">{current.church.name}</span>
          <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Libro</h1>
          <p className="text-sm text-muted-foreground">
            {last
              ? `Última conciliación: ${fortnightName(last.fortnight)}, cerrada el ${dayLabel(localDate(last.closedAt ?? last.openedAt))}.`
              : 'Todavía no hay conciliaciones.'}
          </p>
        </div>
        {canWrite && <RecordButtons bookEmpty={empty} />}
      </header>

      {!canWrite && (
        <Alert variant="info">Usted consulta el libro. Los movimientos los registra el tesorero.</Alert>
      )}

      {empty ? (
        <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-primary">
            <BookOpen aria-hidden="true" className="size-7" />
          </div>
          <h2 className="text-[22px] font-semibold">El libro está vacío</h2>
          <p className="text-[15px] leading-normal text-muted-foreground">
            {canWrite ? 'Registre el primer ingreso o gasto.' : 'Todavía no hay movimientos.'}
          </p>
          {canWrite && <div className="mt-2 w-full">{<RecordFirstButton />}</div>}
        </Card>
      ) : (
        <>
          <Balances
            total={formatPesos(book.total)}
            pending={book.rows.filter((row) => !row.reconciled).length}
            byFund={book.byFund.map((fund) => ({
              key: fund.fundId,
              label: fund.name,
              amount: formatPesos(fund.balance),
              negative: book.overdrawn.includes(fund.fundId),
            }))}
            byChannel={book.byChannel.map((item) => ({ key: item.channel, label: CHANNEL_LABEL[item.channel], amount: formatPesos(item.balance) }))}
          />
          <EntriesByDay days={ledgerByDay(book.rows)} today={today} canWrite={canWrite} />
          <EntriesTable rows={[...book.rows].reverse()} canWrite={canWrite} />
        </>
      )}

      {book.relatedParty.rows.length > 0 && (
        <Card asChild>
          <section aria-labelledby="related-party-title" className="flex flex-col gap-2 p-4">
            <h2 id="related-party-title" className="text-lg font-semibold">
              Pagos a personas vinculadas
            </h2>
            <p className="text-sm text-muted-foreground">Los gastos marcados como pago a una persona vinculada a la tesorería, para revisarlos aparte.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th scope="col" className="px-2 py-2.5">Fecha</th>
                    <th scope="col" className="px-2 py-2.5">Concepto</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Gasto</th>
                  </tr>
                </thead>
                <tbody>
                  {[...book.relatedParty.rows].reverse().map((row) => (
                    <tr key={row.id} className="border-b border-secondary align-top">
                      <td className="px-2 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{dayLabel(row.date)}</td>
                      <td className="px-2 py-2.5 break-words">{row.concept}</td>
                      <td className="px-2 py-2.5 text-right font-bold whitespace-nowrap tabular-nums">{formatPesos(row.expense ?? 0n)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="font-semibold">
                  <tr>
                    <th scope="row" colSpan={2} className="px-2 py-2.5 text-left">
                      Total
                    </th>
                    <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{formatPesos(book.relatedParty.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </Card>
      )}

      {canWrite && !empty && (
        <section aria-label="Traslados">
          <FundTransferForm funds={activeFunds} today={today} />
          <ChannelTransferForm funds={activeFunds} today={today} />
        </section>
      )}
    </main>
  );

  // The provider holds the panel for the whole page, so it stays open while the
  // page refreshes after saving, even when the empty book's card goes away.
  if (!canWrite) return page;
  return (
    <RecordEntryProvider funds={activeFunds} ministries={options(ministries)} lineItems={options(lineItems)} members={members} today={today}>
      {page}
    </RecordEntryProvider>
  );
}
