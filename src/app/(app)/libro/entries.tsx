import { Fragment } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, CloudOff, Loader2, Pencil, Undo2, Wallet } from 'lucide-react';
import { entryTitle, ledgerByDay, type LedgerDay, type LedgerRow } from '@/domain/ledger';
import { accountNet } from '@/domain/ledger-filters';
import { formatPesos } from '@/domain/money';
import type { Further } from '@/domain/pagination';
import { withQuery } from '@/domain/query-filters';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { gapNote } from '../load-more';
import { OnlineLink } from '../offline/needs-connection';
import { useUnsent } from '../offline/unsent';
import { MOVEMENTS } from './filters';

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

function rowAction(row: LedgerRow, canWrite: boolean, query: string | undefined) {
  if (!canWrite || row.unsent) return null;
  if (!row.reconciled) return { href: withQuery(`/libro/${row.id}/editar`, query), label: `Editar ${row.concept}`, title: 'Editar', Icon: Pencil };
  if (row.reversible) return { href: withQuery(`/libro/${row.id}/anular`, query), label: `Anular ${row.concept}`, title: 'Anular', Icon: Undo2 };
  return null;
}

function balanceNote(row: LedgerRow): string | null {
  if (row.transfer || row.income !== null || row.expense !== null) return null;
  return row.net < 0n ? `Resta ${formatPesos(-row.net)} del saldo` : `Suma ${formatPesos(row.net)} al saldo`;
}

export const dayTitle = (date: string, today: string): string => (date === today ? `Hoy · ${dayLabel(date)}` : dayLabel(date));

const ReversedBadge = ({ row }: { row: LedgerRow }) => (row.reversed ? <Badge variant="negative">Anulado</Badge> : null);

const status = (row: LedgerRow) => (row.unsent ? UNSENT : row.reconciled ? 'Conciliado' : 'Pendiente');

const UNSENT = 'Sin enviar';

export function UnsentBadge({ id }: { id?: string }) {
  const { sending } = useUnsent();
  if (id !== undefined && sending?.current === id) {
    return (
      <Badge variant="reconciled" className="gap-1">
        <Loader2 aria-hidden="true" className="size-3 animate-spin motion-reduce:animate-none" />
        Enviando…
      </Badge>
    );
  }
  return (
    <Badge variant="pending" className="gap-1 border border-dashed border-warning/70">
      <CloudOff aria-hidden="true" className="size-3" />
      {UNSENT}
    </Badge>
  );
}

export function EntryIcon({ row, className }: { row: Pick<LedgerRow, 'reversal' | 'type' | 'income' | 'expense'>; className?: string }) {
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
        className,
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

type ListProps = { canWrite: boolean; newId?: string; accountId?: string; query?: string };

function DaySection({ day, headingId, today, canWrite, newId, accountId, query }: ListProps & { day: LedgerDay; headingId: string; today: string }) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className="font-sans text-xs font-semibold tracking-[.05em] text-muted-foreground uppercase">
        {dayTitle(day.date, today)}
      </h3>
      <Card asChild>
        <ul className="px-3.5">
          {day.rows.map((row) => {
            const action = rowAction(row, canWrite, query);
            const content = (
              <>
                <EntryIcon row={row} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold">{entryTitle(row)}</span>
                  <span className="truncate text-[13px] text-muted-foreground">{entryDetail(row)}</span>
                  {row.reversal && <span className="text-[13px] break-words text-muted-foreground">Motivo: {row.reversal.reason}</span>}
                  <span className="self-start empty:hidden">
                    <ReversedBadge row={row} />
                    {row.unsent && <UnsentBadge id={row.id} />}
                  </span>
                  {!row.unsent && <span className="sr-only">{status(row)}</span>}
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
                  <OnlineLink
                    href={action.href}
                    aria-label={action.label}
                    dim={false}
                    className="flex items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
                  >
                    {content}
                  </OnlineLink>
                ) : (
                  <div className="flex items-center gap-3 py-3">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

export function EntriesByDay({
  days,
  today,
  further,
  busy = false,
  ...list
}: ListProps & {
  days: LedgerDay[];
  today: string;
  further?: Further<LedgerRow>;
  busy?: boolean;
}) {
  return (
    <div aria-busy={busy} className={cn('flex flex-col gap-4 md:hidden', busy && 'opacity-60')}>
      {days.map((day) => (
        <DaySection key={day.date} day={day} headingId={`day-${day.date}`} today={today} {...list} />
      ))}
      {further && (
        <>
          <p className="text-center text-sm text-muted-foreground">{gapNote(further.skipped, MOVEMENTS)}</p>
          <DaySection day={ledgerByDay([further.row])[0]} headingId="further-day" today={today} {...list} />
        </>
      )}
    </div>
  );
}

export function EntriesTable({
  rows,
  further,
  canWrite,
  newId,
  accountId,
  query,
  busy = false,
}: ListProps & {
  rows: LedgerRow[];
  further?: Further<LedgerRow>;
  busy?: boolean;
}) {
  return (
    <div aria-busy={busy} className={cn('hidden overflow-x-auto md:block', busy && 'opacity-60')}>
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
          {(further ? [...rows, further.row] : rows).map((row) => {
            const action = rowAction(row, canWrite, query);
            const move = accountMove(row, accountId);
            const income = move !== null ? (move > 0n ? move : null) : row.income;
            const expense = move !== null ? (move < 0n ? -move : null) : row.expense;
            const line = (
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
                    {row.unsent ? <UnsentBadge id={row.id} /> : <Badge variant={row.reconciled ? 'reconciled' : 'pending'}>{status(row)}</Badge>}
                    <ReversedBadge row={row} />
                    {action && (
                      <OnlineLink
                        href={action.href}
                        aria-label={action.label}
                        title={action.title}
                        className="inline-flex size-9 items-center justify-center rounded-lg text-primary outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
                      >
                        <action.Icon aria-hidden="true" className="size-4" />
                      </OnlineLink>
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
            if (row !== further?.row) return line;
            return (
              <Fragment key={row.id}>
                <tr className="border-b border-border">
                  <td colSpan={7} className="px-3 py-3 text-center text-muted-foreground">
                    {gapNote(further.skipped, MOVEMENTS)}
                  </td>
                </tr>
                {line}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
