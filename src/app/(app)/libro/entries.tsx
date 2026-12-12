import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowLeftRight, ArrowUp, Pencil, Undo2, Wallet } from 'lucide-react';
import { entryTitle, type LedgerDay, type LedgerRow } from '@/domain/ledger';
import { accountNet } from '@/domain/ledger-filters';
import { formatPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export const accountText = (row: LedgerRow): string =>
  row.transfer?.toAccountName ? `${row.accountName} → ${row.transfer.toAccountName}` : row.accountName;

export function entryDetail(row: LedgerRow): string {
  if (row.transfer?.toFundName) {
    return [`${row.fundName} → ${row.transfer.toFundName}`, row.accountName].join(' · ');
  }
  if (row.transfer?.toAccountName) return accountText(row);
  return [row.ministryName, row.lineItemName, row.accountName, row.relatedParty ? 'Persona vinculada' : null]
    .filter(Boolean)
    .join(' · ');
}

const moves = (row: LedgerRow) => row.transfer !== null && row.income === null && row.expense === null;

function accountMove(row: LedgerRow, accountId: string | undefined): bigint | null {
  if (!accountId || !row.transfer?.toAccountId) return null;
  const net = accountNet(row, accountId);
  return net === 0n ? null : net;
}

function sub(row: LedgerRow): string {
  if (row.transfer) return entryDetail(row);
  return [row.ministryName, row.lineItemName, row.relatedParty ? 'Persona vinculada' : null].filter(Boolean).join(' · ');
}

function rowAction(row: LedgerRow, canWrite: boolean) {
  if (!canWrite) return null;
  if (!row.reconciled) return { href: `/libro/${row.id}/editar`, label: `Editar ${row.concept}`, title: 'Editar', Icon: Pencil };
  if (row.reversible) return { href: `/libro/${row.id}/anular`, label: `Anular ${row.concept}`, title: 'Anular', Icon: Undo2 };
  return null;
}

function balanceNote(row: LedgerRow): string | null {
  if (row.transfer || row.income !== null || row.expense !== null) return null;
  return row.net < 0n ? `Resta ${formatPesos(-row.net)} del saldo` : `Suma ${formatPesos(row.net)} al saldo`;
}

const ReversedBadge = ({ row }: { row: LedgerRow }) => (row.reversed ? <Badge variant="negative">Anulado</Badge> : null);

const status = (row: LedgerRow) => (row.reconciled ? 'Conciliado' : 'Pendiente');

function Icon({ row }: { row: LedgerRow }) {
  const Arrow = row.reversal
    ? Undo2
    : row.type === 'OPENING_BALANCE'
      ? Wallet
      : row.income !== null
        ? ArrowUp
        : row.expense !== null
          ? ArrowDown
          : ArrowLeftRight;
  return (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-[10px]',
        row.income !== null ? 'bg-accent text-income' : 'bg-muted text-foreground',
      )}
    >
      <Arrow aria-hidden="true" className="size-5" />
    </span>
  );
}

export function signedAmount(row: LedgerRow, accountId?: string): string {
  const net = accountMove(row, accountId) ?? row.net;
  if (net > 0n) return `+${formatPesos(net)}`;
  return formatPesos(net < 0n ? net : row.amount);
}

export function EntriesByDay({
  days,
  today,
  canWrite,
  newId,
  accountId,
  busy = false,
}: {
  days: LedgerDay[];
  today: string;
  canWrite: boolean;
  newId?: string;
  accountId?: string;
  busy?: boolean;
}) {
  return (
    <div aria-busy={busy} className={cn('flex flex-col gap-4 md:hidden', busy && 'opacity-60')}>
      {days.map((day) => (
        <section key={day.date} aria-labelledby={`day-${day.date}`} className="flex flex-col gap-1">
          <h2 id={`day-${day.date}`} className="font-sans text-xs font-semibold tracking-[.05em] text-muted-foreground uppercase">
            {day.date === today ? `Hoy · ${dayLabel(day.date)}` : dayLabel(day.date)}
          </h2>
          <Card asChild>
            <ul className="px-3.5">
              {day.rows.map((row) => {
                const action = rowAction(row, canWrite);
                const content = (
                  <>
                    <Icon row={row} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-semibold">{entryTitle(row)}</span>
                      <span className="truncate text-[13px] text-muted-foreground">{entryDetail(row)}</span>
                      {row.reversal && <span className="text-[13px] break-words text-muted-foreground">Motivo: {row.reversal.reason}</span>}
                      <span className="self-start empty:hidden">
                        <ReversedBadge row={row} />
                      </span>
                      <span className="sr-only">{status(row)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={cn(
                          'text-[15px] font-bold tabular-nums',
                          (row.income !== null || (accountMove(row, accountId) ?? 0n) > 0n) && 'text-income',
                          moves(row) && accountMove(row, accountId) === null && 'font-semibold text-muted-foreground',
                        )}
                      >
                        {signedAmount(row, accountId)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">Saldo {formatPesos(row.balance)}</span>
                    </span>
                  </>
                );
                return (
                  <li
                    key={row.id}
                    className={cn(
                      'border-t border-border first:rounded-t-[inherit] first:border-t-0 last:rounded-b-[inherit]',
                      row.id === newId && '-mx-3.5 bg-new-row px-3.5',
                    )}
                  >
                    {action ? (
                      <Link
                        href={action.href}
                        aria-label={action.label}
                        className="flex items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3 py-3">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}

export const NO_MATCH = 'Ningún movimiento coincide con los filtros.';

export function EntriesTable({
  rows,
  canWrite,
  newId,
  filters,
  footer,
  accountId,
  busy = false,
}: {
  rows: LedgerRow[];
  canWrite: boolean;
  newId?: string;
  filters: ReactNode;
  footer?: ReactNode;
  accountId?: string;
  busy?: boolean;
}) {
  return (
    <Card asChild>
      <section aria-labelledby="ledger-title" className="hidden flex-col md:flex">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <h2 id="ledger-title" className="mr-3 text-lg font-semibold">
            Movimientos
          </h2>
          {filters}
        </div>
        <div aria-busy={busy} className={cn('overflow-x-auto', busy && 'opacity-60')}>
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead className="text-left text-xs font-semibold tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="px-3 py-2.5">Fecha</th>
                <th scope="col" className="px-3 py-2.5">Concepto</th>
                <th scope="col" className="px-3 py-2.5">Cuenta</th>
                <th scope="col" className="px-3 py-2.5">Estado</th>
                <th scope="col" className="px-3 py-2.5 text-right">Ingreso</th>
                <th scope="col" className="px-3 py-2.5 text-right">Gasto</th>
                <th scope="col" className="px-3 py-2.5 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const action = rowAction(row, canWrite);
                const move = accountMove(row, accountId);
                const income = move !== null ? (move > 0n ? move : null) : row.income;
                const expense = move !== null ? (move < 0n ? -move : null) : row.expense;
                return (
                  <tr key={row.id} className={cn('border-b border-border last:border-b-0', row.id === newId && 'bg-new-row')}>
                    <td className="px-3 py-3 whitespace-nowrap text-muted-foreground tabular-nums">{dayLabel(row.date)}</td>
                    <td className="px-3 py-3">
                      <span className="flex flex-col gap-0.5">
                        <span className="font-semibold break-words">{entryTitle(row)}</span>
                        {sub(row) && <span className="text-xs text-muted-foreground">{sub(row)}</span>}
                        {row.reversal && <span className="text-xs break-words text-muted-foreground">Motivo: {row.reversal.reason}</span>}
                        {moves(row) && move === null && (
                          <span className="text-xs text-muted-foreground tabular-nums">Traslado de {formatPesos(row.amount)}</span>
                        )}
                        {balanceNote(row) && <span className="text-xs text-muted-foreground tabular-nums">{balanceNote(row)}</span>}
                      </span>
                    </td>
                    <td className="px-3 py-3">{accountText(row)}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-1">
                        <Badge variant={row.reconciled ? 'reconciled' : 'pending'}>{status(row)}</Badge>
                        <ReversedBadge row={row} />
                        {action && (
                          <Link
                            href={action.href}
                            aria-label={action.label}
                            title={action.title}
                            className="inline-flex size-9 items-center justify-center rounded-lg text-primary outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
                          >
                            <action.Icon aria-hidden="true" className="size-4" />
                          </Link>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-bold whitespace-nowrap text-income tabular-nums">
                      {income === null ? '' : formatPesos(income)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold whitespace-nowrap tabular-nums">
                      {expense === null ? '' : formatPesos(expense)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatPesos(row.balance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="px-4 py-8 text-center text-[15px] text-muted-foreground">{NO_MATCH}</p>}
        {footer}
      </section>
    </Card>
  );
}
