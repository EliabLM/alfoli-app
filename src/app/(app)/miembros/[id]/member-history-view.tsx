'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { ChevronLeft, Pencil, Receipt } from 'lucide-react';
import type { HistoryKind, HistoryLine } from '@/domain/member-history';
import {
  MONTH_NAMES,
  historyFiltersToQuery,
  periodLabel,
  readHistoryFilters,
  type HistoryFilters,
  type HistoryPeriod,
  type HistoryYear,
} from '@/domain/member-history-filters';
import { MEMBER_TYPE_LABELS } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { fortnightName } from '@/domain/reconciliation';
import { dayLabel, longDayLabel } from '@/domain/time';
import type { MemberHistoryPage } from '@/server/treasury';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { LoadMore, type Noun } from '../../load-more';
import { orOffline } from '../../or-offline';
import { useFormAction } from '../../use-form-action';
import { useOnAccepted } from '../../use-on-answer';
import { NotLoaded } from '../../load-state';
import { usePages, type PagesRequest } from '../../use-pages';
import { Avatar, ConfirmDeactivate, MemberSheet, type MemberFormActions } from '../member-form';

export type MemberHistoryActions = MemberFormActions & {
  page: (memberId: string, request: PagesRequest) => Promise<MemberHistoryPage>;
};

export type MemberHistoryProps = {
  history: MemberHistoryPage;
  backQuery: string;
  canWrite: boolean;
  claims?: boolean;
  actions: MemberHistoryActions;
};

const KIND_LABELS: Record<HistoryKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' };

const minutesPath = (reconciliationId: string) => `/conciliacion/${reconciliationId}`;

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

const linkClass = 'font-semibold text-primary underline-offset-2 hover:underline';

function FortnightLink({ id, fortnights, lower }: { id: string; fortnights: Record<string, string>; lower?: boolean }) {
  const fortnight = fortnights[id];
  if (!fortnight) return <span>—</span>;
  const name = fortnightName(fortnight);
  return (
    <Link href={minutesPath(id)} className={linkClass}>
      {lower ? name : capitalized(name)}
    </Link>
  );
}

function Taken({ line, fortnights }: { line: HistoryLine; fortnights: Record<string, string> }) {
  return line.reconciliationId ? (
    <FortnightLink id={line.reconciliationId} fortnights={fortnights} />
  ) : (
    <span className="text-muted-foreground">Pendiente</span>
  );
}

function ReversalNote({ line, fortnights }: { line: HistoryLine; fortnights: Record<string, string> }) {
  if (!line.reversal) return null;
  const { reconciliationId } = line.reversal;
  return reconciliationId ? (
    <p className="text-[13px] text-muted-foreground">
      Anulado en la <FortnightLink id={reconciliationId} fortnights={fortnights} lower />
    </p>
  ) : (
    <p className="text-[13px] text-muted-foreground">Anulado · pendiente de conciliar</p>
  );
}

const kindBadge = (kind: HistoryKind) => <Badge variant={kind === 'TITHE' ? 'reconciled' : 'info'}>{KIND_LABELS[kind]}</Badge>;

const amountClass = (line: HistoryLine) =>
  cn('font-semibold whitespace-nowrap tabular-nums', line.reversal && 'text-muted-foreground line-through');

function LineCards({ history }: { history: MemberHistoryPage }) {
  const { accounts, fortnights } = history;
  const lines = history.page.rows;
  return (
    <Card asChild className="overflow-hidden md:hidden">
      <ul aria-label="Diezmos y ofrendas" className="divide-y divide-border">
        {lines.map((line) => (
          <li key={line.id} className={cn('flex flex-col gap-1.5 p-3.5', line.reversal && 'bg-secondary')}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium whitespace-nowrap">{dayLabel(line.date)}</span>
                {kindBadge(line.kind)}
                {line.reversal && <Badge variant="negative">Anulado</Badge>}
              </div>
              <span className={amountClass(line)}>{formatPesos(line.amount)}</span>
            </div>
            <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
              <span>{accounts[line.accountId] ?? '—'}</span>
              <span aria-hidden="true">·</span>
              <Taken line={line} fortnights={fortnights} />
            </p>
            {line.concept && <p className="text-sm [overflow-wrap:anywhere]">{line.concept}</p>}
            <ReversalNote line={line} fortnights={fortnights} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const th = 'border-b border-border px-4 py-2.5 text-left text-xs font-semibold tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase';
const td = 'border-b border-border px-4 py-3 text-sm align-top';

function LineTable({ history }: { history: MemberHistoryPage }) {
  const { accounts, fortnights } = history;
  const lines = history.page.rows;
  return (
    <Card className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
        <thead>
          <tr>
            <th className={th}>Fecha</th>
            <th className={th}>Clase</th>
            <th className={th}>Cuenta</th>
            <th className={th}>Quincena</th>
            <th className={cn(th, 'text-right')}>Monto</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className={cn(line.reversal && 'bg-secondary')}>
              <td className={cn(td, 'whitespace-nowrap tabular-nums')}>{dayLabel(line.date)}</td>
              <td className={td}>
                <div className="flex flex-col items-start gap-1">
                  <span className="flex items-center gap-2">
                    {kindBadge(line.kind)}
                    {line.reversal && <Badge variant="negative">Anulado</Badge>}
                  </span>
                  {line.concept && <span className="[overflow-wrap:anywhere]">{line.concept}</span>}
                </div>
              </td>
              <td className={td}>{accounts[line.accountId] ?? '—'}</td>
              <td className={td}>
                <div className="flex flex-col gap-0.5">
                  <Taken line={line} fortnights={fortnights} />
                  <ReversalNote line={line} fortnights={fortnights} />
                </div>
              </td>
              <td className={cn(td, 'text-right')}>
                <span className={amountClass(line)}>{formatPesos(line.amount)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

const totalsTitle = (period: HistoryPeriod) => (period.year === 'ALL' ? 'Totales desde siempre' : `Totales de ${periodLabel(period)}`);

function totalsNote(period: HistoryPeriod, shown: number, total: number) {
  if (shown >= total) return 'Lo anulado no suma.';
  const scope = period.year === 'ALL' ? '' : ` de ${periodLabel(period)}`;
  return `De las ${total} líneas${scope}, no solo de las ${shown} que se ven. Lo anulado no suma.`;
}

function Totals({ history }: { history: MemberHistoryPage }) {
  const { totals, period, page } = history;
  const figures = [
    ['Diezmos', totals.tithes],
    ['Ofrendas', totals.offerings],
    ['Total', totals.total],
  ] as const;
  return (
    <Card className="flex flex-col gap-3 p-4 md:max-w-xl md:self-end">
      <h2 className="text-[15px] font-semibold">{totalsTitle(period)}</h2>
      <dl role="group" aria-label="Totales" className="grid grid-cols-3 gap-3">
        {figures.map(([label, amount]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase">{label}</dt>
            <dd className={cn('tabular-nums', label === 'Total' ? 'text-lg font-bold' : 'text-base font-semibold')}>{formatPesos(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{totalsNote(period, page.rows.length, page.total)}</p>
    </Card>
  );
}

function Nothing({ name }: { name: string }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
        <Receipt aria-hidden="true" className="size-7" />
      </div>
      <h2 className="text-[22px] font-semibold">Todavía no hay nada</h2>
      <p className="text-[15px] leading-normal text-muted-foreground">Todavía no hay diezmos ni ofrendas con el nombre de {name}.</p>
    </Card>
  );
}

function NoneInPeriod({ period, onYear, onEvery }: { period: HistoryPeriod; onYear: () => void; onEvery: () => void }) {
  return (
    <Card role="status" className="flex flex-col items-center gap-2.5 px-5 py-7 text-center">
      <b className="text-base leading-[22px]">{`No hay diezmos ni ofrendas en ${periodLabel(period)}.`}</b>
      <span className="text-sm text-muted-foreground">Pruebe con otro mes o vea todo.</span>
      {period.month ? (
        <Button type="button" variant="outline" onClick={onYear}>
          Ver todo el año
        </Button>
      ) : (
        <Button type="button" variant="outline" onClick={onEvery}>
          Ver todos los años
        </Button>
      )}
    </Card>
  );
}

function PeriodFields({
  years,
  year,
  month,
  onYear,
  onMonth,
}: {
  years: number[];
  year: HistoryYear;
  month: number | undefined;
  onYear: (year: HistoryYear) => void;
  onMonth: (month: number | undefined) => void;
}) {
  const label = 'flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold';
  return (
    <div role="group" aria-label="Periodo" className="grid grid-cols-2 gap-2.5 md:max-w-sm">
      <label className={label}>
        Año
        <Select value={String(year === 'ALL' ? 'todos' : year)} onChange={(event) => onYear(event.target.value === 'todos' ? 'ALL' : Number(event.target.value))}>
          {years.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          <option value="todos">Todos</option>
        </Select>
      </label>
      <label className={label}>
        Mes
        <Select
          value={month ? String(month) : 'todos'}
          disabled={year === 'ALL'}
          onChange={(event) => onMonth(event.target.value === 'todos' ? undefined : Number(event.target.value))}
        >
          <option value="todos">Todos</option>
          {MONTH_NAMES.map((name, index) => (
            <option key={name} value={index + 1}>
              {capitalized(name)}
            </option>
          ))}
        </Select>
      </label>
    </div>
  );
}

function ClaimBand({
  member,
  canWrite,
  change,
  onCleared,
}: {
  member: MemberHistoryPage['member'];
  canWrite: boolean;
  change: MemberFormActions['change'];
  onCleared: () => void;
}) {
  const [state, submit, pending] = useFormAction(orOffline(change), { form: 'member-change' });
  useOnAccepted(state, onCleared);
  if (!member.claimSince) return null;
  return (
    <Alert variant="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">Reclamo en trámite desde el {longDayLabel(member.claimSince)}</span>
        {canWrite && (
          <form action={submit} className="flex flex-col gap-1.5">
            <input type="hidden" name="memberId" value={member.id} />
            <input type="hidden" name="operation" value="clear-claim" />
            <Button type="submit" variant="outline" disabled={pending}>
              Quitar la marca: ya se resolvió
            </Button>
            {state.error && (
              <span role="alert" className="text-[13px] text-destructive">
                {state.error}
              </span>
            )}
          </form>
        )}
      </div>
    </Alert>
  );
}

const LINES: Noun = ['línea', 'líneas'];

function useHistoryFilters(backQuery: string) {
  const pathname = usePathname();
  const address = readHistoryFilters(useSearchParams());
  const addressQuery = historyFiltersToQuery(address);
  const [current, setCurrent] = useState({ addressQuery, asked: address });
  if (current.addressQuery !== addressQuery) setCurrent({ addressQuery, asked: address });

  const change = useCallback(
    (filters: HistoryFilters) => {
      setCurrent((before) => ({ ...before, asked: filters }));
      const query = [backQuery, historyFiltersToQuery(filters)].filter(Boolean).join('&');
      window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
    },
    [pathname, backQuery],
  );
  return { asked: current.asked, query: historyFiltersToQuery(current.asked), change };
}

export function MemberHistoryView({ history, backQuery, canWrite, claims = false, actions }: MemberHistoryProps) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const filters = useHistoryFilters(backQuery);
  const { page, ...rest } = actions;
  const memberId = history.member.id;
  const load = useCallback((request: PagesRequest) => page(memberId, request), [page, memberId]);
  const { data: book, filtering, status, retry, reload, more, moreStatus } = usePages<HistoryLine, MemberHistoryPage>(history, load, filters.query);
  const { member, period, years } = book;
  const lines = book.page.rows;
  const { asked } = filters;
  const askedYear = asked.year === 'ALL' || (asked.year !== undefined && years.includes(asked.year)) ? asked.year : undefined;
  const year = filtering ? (askedYear ?? period.year) : period.year;
  const month = year === 'ALL' ? undefined : filtering ? asked.month : period.month;
  const done = (message: string) => {
    setEditing(false);
    setConfirming(false);
    setToast(message);
    reload();
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Link
          href={backQuery ? `/miembros?${backQuery}` : '/miembros'}
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Volver a Miembros
        </Link>
        {canWrite && (
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        )}
      </div>

      <header className="flex items-center gap-3 md:gap-4">
        <Avatar name={member.name} active={member.active} className="size-12 text-base md:size-14 md:text-lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[28px] leading-[34px] font-semibold break-words md:text-[32px] md:leading-10">{member.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{MEMBER_TYPE_LABELS[member.type]}</span>
            <Badge variant={member.active ? 'reconciled' : 'restricted'}>{member.active ? 'Activo' : 'Desactivado'}</Badge>
          </div>
        </div>
      </header>

      {claims && (
        <ClaimBand member={member} canWrite={canWrite} change={actions.change} onCleared={() => done('Se quitó la marca. Queda en la bitácora.')} />
      )}

      {!member.active && (
        <Alert variant="info">
          Este miembro está desactivado: ya no aparece al registrar un diezmo nuevo. Su historial se conserva.
        </Alert>
      )}

      {book.recorded === 0 ? (
        <Nothing name={member.name} />
      ) : (
        <>
          <PeriodFields
            years={years}
            year={year}
            month={month}
            onYear={(next) => filters.change({ year: next, month })}
            onMonth={(next) => filters.change({ year: askedYear, month: next })}
          />
          {status !== 'ready' ? (
            <Card className="px-4">
              <NotLoaded reloading={{ status, retry }} what="el historial" />
            </Card>
          ) : (
            <>
              {lines.length === 0 ? (
                <NoneInPeriod
                  period={period}
                  onYear={() => filters.change({ year: period.year })}
                  onEvery={() => filters.change({ year: 'ALL' })}
                />
              ) : (
                <section aria-label="Diezmos y ofrendas" aria-busy={filtering} className={cn('flex flex-col gap-3', filtering && 'opacity-60')}>
                  <LineCards history={book} />
                  <LineTable history={book} />
                  {!filtering && (
                    <LoadMore shown={lines.length} total={book.page.total} noun={LINES} filtered={false} status={moreStatus} onMore={more} />
                  )}
                </section>
              )}
              <Totals history={book} />
            </>
          )}
        </>
      )}

      {editing && !confirming && (
        <MemberSheet
          target={{ member }}
          actions={rest}
          onClose={() => setEditing(false)}
          onSaved={(message) => done(message)}
          onDeactivate={() => setConfirming(true)}
          claims={claims}
        />
      )}
      {confirming && (
        <ConfirmDeactivate
          member={member}
          action={actions.change}
          onCancel={() => setConfirming(false)}
          onDone={() => done('Miembro desactivado. Su historial se conserva.')}
        />
      )}
      {toast && (
        <Toast onClose={() => setToast(null)} className="bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-6">
          {toast}
        </Toast>
      )}
    </>
  );
}
