import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Channel, LedgerRow } from '@/domain/ledger';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatPesos } from '@/domain/money';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getLedger, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { AppHeader } from '../app-header';
import { ExpenseForm } from './expense-form';
import { IncomeForm } from './income-form';
import { ChannelTransferForm, FundTransferForm } from './transfer-forms';

export const metadata: Metadata = { title: 'Libro · Alfolí' };

const CHANNEL_LABEL: Record<Channel, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

/** 2026-12-06 → 6/12/2026, as the treasurer writes it. */
function showDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${Number(day)}/${Number(month)}/${year}`;
}

function Balances({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  /** `negative` marks a restricted fund below zero: red, and said in words too. */
  items: { key: string; label: string; balance: bigint; negative?: boolean }[];
}) {
  return (
    <Card asChild>
    <section aria-labelledby={id} className="p-4">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      <ul className="mt-2 divide-y divide-border">
        {items.map((item) => (
          <li key={item.key} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 break-words">
              {item.label}
              {item.negative && <Badge variant="negative" className="ml-2">En negativo</Badge>}
            </span>
            <span className={`shrink-0 font-serif font-bold tabular-nums ${item.negative ? 'text-destructive' : ''}`}>
              {formatPesos(item.balance)}
            </span>
          </li>
        ))}
      </ul>
    </section>
    </Card>
  );
}

/** Under the concept: where the money is and, for an expense, who spent it; for a transfer, where it goes. */
function detail(row: LedgerRow): string {
  if (row.transfer?.toFundName) {
    return [`${row.fundName} → ${row.transfer.toFundName}`, CHANNEL_LABEL[row.channel]].join(' · ');
  }
  if (row.transfer?.toChannel) {
    return [row.fundName, `${CHANNEL_LABEL[row.channel]} → ${CHANNEL_LABEL[row.transfer.toChannel]}`].join(' · ');
  }
  return [
    row.fundName,
    CHANNEL_LABEL[row.channel],
    row.ministryName,
    row.lineItemName,
    row.relatedParty ? 'Persona vinculada' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default async function LedgerPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const db = getDb();
  const userId = current.user.id;
  const [book, funds, ministries, lineItems, members] = await Promise.all([
    getLedger(db, userId),
    listFunds(db, userId),
    listMinistries(db, userId, { activeOnly: true }),
    listLineItems(db, userId, { activeOnly: true }),
    // Only the treasurer records, so only the treasurer needs the members for the form.
    canWrite ? listMembers(db, userId, { activeOnly: true }) : Promise.resolve([]),
  ]);
  const activeFunds = funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }));
  const options = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Libro</h1>
        <p className="mt-1 text-muted-foreground">Cada movimiento con su fecha real. Los saldos se calculan con todos los movimientos.</p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Balances
            id="balance-by-fund"
            title="Saldo por fondo"
            items={book.byFund.map((fund) => ({
              key: fund.fundId,
              label: fund.name,
              balance: fund.balance,
              negative: book.overdrawn.includes(fund.fundId),
            }))}
          />
          <Balances
            id="balance-by-channel"
            title="Saldo por medio"
            items={book.byChannel.map((item) => ({ key: item.channel, label: CHANNEL_LABEL[item.channel], balance: item.balance }))}
          />
        </div>

        {canWrite && <IncomeForm funds={activeFunds} members={members} today={localDate(new Date())} />}
        {canWrite && <FundTransferForm funds={activeFunds} today={localDate(new Date())} />}
        {canWrite && <ChannelTransferForm funds={activeFunds} today={localDate(new Date())} />}
        {canWrite && (
          <ExpenseForm funds={activeFunds} ministries={options(ministries)} lineItems={options(lineItems)} today={localDate(new Date())} />
        )}

        <section aria-labelledby="ledger-title" className="mt-6">
          <h2 id="ledger-title" className="font-semibold">
            Movimientos
          </h2>
          {book.rows.length === 0 ? (
            <p className="mt-2 text-muted-foreground">Todavía no hay movimientos.</p>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-2 sm:px-3">Fecha</th>
                    <th scope="col" className="px-2 py-2 sm:px-3">Concepto</th>
                    <th scope="col" className="px-2 py-2 text-right sm:px-3">Ingreso</th>
                    <th scope="col" className="px-2 py-2 text-right sm:px-3">Gasto</th>
                    <th scope="col" className="px-2 py-2 text-right sm:px-3">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {book.rows.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="px-2 py-2 whitespace-nowrap tabular-nums sm:px-3">{showDate(row.date)}</td>
                      <td className="px-2 py-2 break-words sm:px-3">
                        {row.concept}
                        {row.transfer && <span className="ml-2 whitespace-nowrap font-medium tabular-nums">{formatPesos(row.amount)}</span>}
                        {row.memberName && <span className="font-medium"> · {row.memberName}</span>}
                        <span className="block text-xs text-muted-foreground">
                          {detail(row)}
                        </span>
                        {/* The Design's badges: a reconciled entry is not edited any more, only reversed. */}
                        <span
                          className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.reconciled ? 'bg-[#E4EFE9] text-[#1F5C45]' : 'bg-[#FDF3DC] text-[#7A4B00]'}`}
                        >
                          {row.reconciled ? 'Conciliado' : 'Pendiente'}
                        </span>
                        {canWrite && !row.reconciled && (
                          <Link
                            href={`/libro/${row.id}/editar`}
                            aria-label={`Editar ${row.concept}`}
                            className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
                          >
                            Editar
                          </Link>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3">
                        {row.income === null ? '' : formatPesos(row.income)}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3">
                        {row.expense === null ? '' : formatPesos(row.expense)}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums font-medium sm:px-3">
                        {formatPesos(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="related-party-title" className="mt-6">
          <h2 id="related-party-title" className="font-semibold">
            Pagos a personas vinculadas
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Los gastos marcados como pago a una persona vinculada a la tesorería, para revisarlos aparte.</p>
          {book.relatedParty.rows.length === 0 ? (
            <p className="mt-2 text-muted-foreground">No hay pagos marcados.</p>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-2 sm:px-3">Fecha</th>
                    <th scope="col" className="px-2 py-2 sm:px-3">Concepto</th>
                    <th scope="col" className="px-2 py-2 text-right sm:px-3">Gasto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {book.relatedParty.rows.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="px-2 py-2 whitespace-nowrap tabular-nums sm:px-3">{showDate(row.date)}</td>
                      <td className="px-2 py-2 break-words sm:px-3">
                        {row.concept}
                        <span className="block text-xs text-muted-foreground">{detail(row)}</span>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3">{formatPesos(row.expense ?? 0n)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border bg-muted font-medium">
                  <tr>
                    <th scope="row" colSpan={2} className="px-2 py-2 text-left sm:px-3">Total</th>
                    <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3">{formatPesos(book.relatedParty.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
