'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { activeRange } from '@/domain/date-filters';
import { fundEntryQuery } from '@/domain/entry-return';
import { fundFiltersToQuery, FUND_SIDES, readFundFilters, type FundLedgerFilters, type FundSide } from '@/domain/fund-ledger-filters';
import { outflowInput, repeatOutflow, type FundLedgerRow, type OutflowInput } from '@/domain/fund-ledger';
import type { Fund } from '@/domain/funds';
import { ledgerByDay, type LedgerDay } from '@/domain/ledger';
import { formatPesos, type Cents } from '@/domain/money';
import { placeSaved } from '@/domain/pagination';
import { withQuery } from '@/domain/query-filters';
import { dayLabel } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { FilterBar, ListSection, NoResults, type Filter } from '../../filter-bar';
import { TableDownload } from '../../table-download';
import type { FormState } from '../../form-state';
import { dayTitle, EntryIcon, UnsentBadge } from '../../libro/entries';
import { AmountField } from '../../libro/entry-form';
import { useKeepFundCopy } from '../../offline/keep-copy';
import { OnlineButton } from '../../offline/needs-connection';
import { useNeedsConnection, useOfflineMode } from '../../offline/offline-mode';
import { KeptUnsentNote, UnsentSaved, useRecordUnsentOutflow } from '../../offline/record-unsent';
import { loadSavedFund } from '../../offline/saved-fund';
import { unsentOutflowsOf, useUnsent } from '../../offline/unsent';
import { NotLoaded } from '../../load-state';
import { gapNote, LoadMore, type Noun } from '../../load-more';
import { NOT_DELETED, orOffline } from '../../or-offline';
import type { PrintOutcome } from '../../print-outcome';
import { useFormAction } from '../../use-form-action';
import { useOnAccepted } from '../../use-on-answer';
import { useSendOnce } from '../../use-send-once';
import { usePages, type PagesRequest } from '../../use-pages';
import type { FundBook } from './load-fund-book';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type OutflowActions = { record: Action; edit: Action; remove: Action };

export type FundLedgerViewProps = {
  fund: { id: string; name: string; active: boolean; kind?: Fund['kind'] };
  initial: FundBook;
  load: (request: PagesRequest) => Promise<FundBook>;
  canWrite: boolean;
  today: string;
  actions: OutflowActions;
  downloadable?: boolean;
  print?: (query: string) => Promise<PrintOutcome>;
};

const MOVEMENTS: Noun = ['movimiento', 'movimientos'];
const COLUMNS = '@min-[40rem]:grid-cols-[6rem_minmax(0,1fr)_5.5rem_5.5rem_5.75rem] @min-[40rem]:gap-x-2 @min-[40rem]:px-3';
const WITH_ACTIONS =
  '@min-[40rem]:grid-cols-[6rem_minmax(0,1fr)_5.5rem_5.5rem_5.75rem_7.25rem] @min-[46rem]:grid-cols-[6rem_minmax(0,1fr)_5.75rem_5.75rem_6rem_12rem]';
const ACTION = 'px-1.5 text-[13px] sm:h-8';
const CHANGE_NOTE = 'fund-change-needs-connection';

type Mode = { kind: 'new' } | { kind: 'edit'; outflowId: string };
type Message = { text: ReactNode; warning: boolean };

const EMPTY = (today: string): OutflowInput => ({ date: today, concept: '', amount: '' });

function OutflowForm({
  fundId,
  today,
  mode,
  values,
  onValues,
  onCancel,
  onSaved,
  onEarlier,
  actions,
  formRef,
  funds,
}: {
  fundId: string;
  funds: readonly Fund[];
  today: string;
  mode: Mode;
  values: OutflowInput;
  onValues: (values: OutflowInput) => void;
  onCancel: () => void;
  onSaved: (state: FormState, edited: boolean) => void;
  onEarlier: () => void;
  actions: OutflowActions;
  formRef: React.RefObject<HTMLFormElement | null>;
}) {
  const sent = useRef<Mode>(mode);
  const offline = useNeedsConnection();
  const keeping = useOfflineMode();
  const unsent = useRecordUnsentOutflow(funds);
  const sendOnce = useSendOnce(actions.record, onEarlier, keeping ? unsent : undefined);
  const record = offline ? unsent : sendOnce;
  const [state, submit, pending] = useFormAction((previous: FormState, form: FormData) => {
    sent.current = form.get('outflowId') ? { kind: 'edit', outflowId: String(form.get('outflowId')) } : { kind: 'new' };
    return (form.get('outflowId') ? orOffline(actions.edit) : record)(previous, form);
  }, { form: 'outflow' });
  useOnAccepted(state, () => onSaved(state, sent.current.kind === 'edit'));
  const id = useId();
  const editing = mode.kind === 'edit';
  const title = editing ? 'Corregir salida' : 'Registrar salida';
  const changed = editing || values.concept !== '' || values.amount !== '' || values.date !== today;

  return (
    <Card asChild>
      <form
        ref={formRef}
        action={submit}
        aria-label={title}
        noValidate
        className="flex scroll-mt-4 flex-col gap-3 p-4 lg:sticky lg:top-6 lg:w-[300px] lg:flex-none lg:p-5"
      >
        <h2 className="text-xl font-semibold">{title}</h2>
        {editing && <input type="hidden" name="outflowId" value={mode.outflowId} />}
        <input type="hidden" name="fundId" value={fundId} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-date`}>Fecha</Label>
          <Input
            id={`${id}-date`}
            name="date"
            type="date"
            value={values.date}
            onChange={(event) => onValues({ ...values, date: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-concept`}>Concepto</Label>
          <Input
            id={`${id}-concept`}
            name="concept"
            autoComplete="off"
            placeholder="Ej.: Líder de alabanza: nombre y apellido"
            value={values.concept}
            onChange={(event) => onValues({ ...values, concept: event.target.value })}
          />
        </div>
        <AmountField value={values.amount} onChange={(amount) => onValues({ ...values, amount })} />
        <FormError error={state.error} />
        {offline && !editing && <KeptUnsentNote />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Guardando…' : editing ? 'Guardar cambios' : 'Registrar salida'}
          </Button>
          {changed && (
            <Button variant="outline" type="button" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
        <p className="text-[13px] text-muted-foreground">
          Aquí solo se registran salidas: la plata del fondo entra por el reparto.
        </p>
        <p className="text-[13px] text-muted-foreground">Una salida no lleva cuenta y no entra en la conciliación.</p>
      </form>
    </Card>
  );
}

function DeleteButton({ row, fundId, action, onDeleted }: { row: FundLedgerRow; fundId: string; action: Action; onDeleted: () => void }) {
  const [state, submit, pending] = useFormAction(orOffline(action, NOT_DELETED), { form: 'outflow-delete' });
  useOnAccepted(state, onDeleted);
  return (
    <form action={submit} className="contents">
      <input type="hidden" name="outflowId" value={row.id} />
      <input type="hidden" name="fundId" value={fundId} />
      <OnlineButton
        note={CHANGE_NOTE}
        type="submit"
        variant="ghost"
        size="sm"
        disabled={pending}
        className={ACTION}
        onClick={(event) => {
          if (!window.confirm(`¿Borrar la salida «${row.concept}»? Queda en la bitácora.`)) event.preventDefault();
        }}
      >
        Borrar
      </OnlineButton>
      {state.error && (
        <p role="alert" className="basis-full text-[13px] text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

function Balance({ amount }: { amount: Cents }) {
  return (
    <>
      <span className="@min-[40rem]:hidden">{`Saldo ${formatPesos(amount)}`}</span>
      <span className="hidden @min-[40rem]:inline">
        <span className="sr-only">Saldo </span>
        {formatPesos(amount)}
      </span>
    </>
  );
}

function Amount({ side, amount }: { side: 'Entra' | 'Sale'; amount: Cents }) {
  return (
    <>
      <span className="sr-only">{`${side} ${formatPesos(amount)}`}</span>
      <span aria-hidden="true" className="@min-[40rem]:hidden">
        {side === 'Entra' ? `+${formatPesos(amount)}` : formatPesos(-amount)}
      </span>
      <span aria-hidden="true" className="hidden @min-[40rem]:inline">
        {formatPesos(amount)}
      </span>
    </>
  );
}

function entryNote(row: FundLedgerRow): string | null {
  if (row.source !== 'ENTRY') return null;
  return `Del libro · ${row.reconciled ? 'Conciliado' : 'Pendiente'}`;
}

function Movement({
  row,
  fundId,
  canWrite,
  canRecord,
  actions,
  linkQuery,
  highlighted,
  onRepeat,
  onEdit,
  onDeleted,
}: {
  row: FundLedgerRow;
  fundId: string;
  canWrite: boolean;
  canRecord: boolean;
  actions: OutflowActions;
  linkQuery: string;
  highlighted: boolean;
  onRepeat: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const note = entryNote(row);
  const link = !canWrite || row.source !== 'ENTRY'
    ? null
    : !row.reconciled
      ? { href: withQuery(`/libro/${row.id}/editar`, linkQuery), label: 'Editar' }
      : row.reversible
        ? { href: withQuery(`/libro/${row.id}/anular`, linkQuery), label: 'Anular' }
        : null;
  const outflow = canRecord && row.source === 'OUTFLOW' && !row.unsent;
  const figure = 'text-right text-[15px] font-bold tabular-nums whitespace-nowrap @min-[40rem]:font-semibold';
  return (
    <li
      aria-label={row.concept}
      className={cn('grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-b border-border px-4 py-3 first:rounded-t-[inherit] last:rounded-b-[inherit] last:border-b-0', COLUMNS, canWrite && WITH_ACTIONS, '@min-[40rem]:items-center', highlighted && 'bg-new-row')}
    >
      <EntryIcon row={{ reversal: row.reversal, type: row.type === 'OUTFLOW' ? 'EXPENSE' : row.type, income: row.in, expense: row.out }} className="@min-[40rem]:hidden" />
      <span className="hidden whitespace-nowrap text-muted-foreground tabular-nums @min-[40rem]:col-start-1 @min-[40rem]:row-start-1 @min-[40rem]:block @min-[40rem]:text-sm">{dayLabel(row.date)}</span>
      <span className="col-start-2 row-start-1 flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold break-words">{row.concept}</span>
        <span className={cn('flex flex-wrap gap-x-1 text-[13px] text-muted-foreground', !note && '@min-[40rem]:hidden')}>
          <span aria-hidden="true" className="@min-[40rem]:hidden">
            {row.in !== null ? 'Entra' : 'Sale'}
          </span>
          {note && <span aria-hidden="true" className="@min-[40rem]:hidden">·</span>}
          {note && <span>{note}</span>}
        </span>
        {row.reversal && <span className="text-[13px] break-words text-muted-foreground">Motivo: {row.reversal.reason}</span>}
        {row.reversed && (
          <span className="self-start">
            <Badge variant="negative">Anulado</Badge>
          </span>
        )}
        {row.unsent && (
          <span className="self-start">
            <UnsentBadge id={row.id} />
          </span>
        )}
      </span>
      <span className="col-start-3 row-start-1 flex flex-col items-end gap-0.5 @min-[40rem]:contents">
      <span className={cn(figure, 'text-income @min-[40rem]:col-start-3 @min-[40rem]:row-start-1', row.in === null && 'hidden @min-[40rem]:block')}>
        {row.in !== null && <Amount side="Entra" amount={row.in} />}
      </span>
      <span className={cn(figure, '@min-[40rem]:col-start-4 @min-[40rem]:row-start-1', row.out === null && 'hidden @min-[40rem]:block')}>
        {row.out !== null && <Amount side="Sale" amount={row.out} />}
      </span>
      <span className={cn('text-right text-[13px] whitespace-nowrap text-muted-foreground tabular-nums @min-[40rem]:col-start-5 @min-[40rem]:row-start-1 @min-[40rem]:text-sm @min-[40rem]:text-foreground', row.balance < 0n && 'text-destructive @min-[40rem]:text-destructive')}>
        <Balance amount={row.balance} />
      </span>
      </span>
      {(outflow || link) && (
        <span
          role="group"
          aria-label={`Acciones de ${row.concept}`}
          className="col-start-2 col-end-4 row-start-2 -ml-1.5 flex flex-wrap items-center gap-x-1 @min-[40rem]:col-start-6 @min-[40rem]:col-end-7 @min-[40rem]:row-start-1 @min-[40rem]:gap-x-0"
        >
          {outflow && (
            <>
              <Button type="button" variant="ghost" size="sm" className={ACTION} onClick={onRepeat}>
                Repetir
              </Button>
              <OnlineButton note={CHANGE_NOTE} type="button" variant="ghost" size="sm" className={ACTION} onClick={onEdit}>
                Corregir
              </OnlineButton>
              <DeleteButton row={row} fundId={fundId} action={actions.remove} onDeleted={onDeleted} />
            </>
          )}
          {link && (
            <Link
              href={link.href}
              className={cn('inline-flex h-11 items-center rounded-lg font-semibold text-primary outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:h-9', ACTION)}
            >
              {link.label}
            </Link>
          )}
        </span>
      )}
    </li>
  );
}

function useUnsentFundLedger(fundId: string, load: (request: PagesRequest) => Promise<FundBook>) {
  const offline = useNeedsConnection();
  const { items } = useUnsent();
  const outflows = useMemo(() => unsentOutflowsOf(items).filter((outflow) => outflow.fundId === fundId), [items, fundId]);
  const fromCopy = useCallback((request: PagesRequest) => loadSavedFund(fundId, outflows, request), [fundId, outflows]);
  const local = offline || outflows.length > 0;
  return { load: local ? fromCopy : load, key: outflows.map(({ id }) => id).join(' ') };
}

export function FundLedgerView({ fund, initial, load, canWrite, today, actions, downloadable = false, print }: FundLedgerViewProps) {
  const params = useSearchParams();
  const pathname = usePathname();
  const asked = readFundFilters(params);
  const source = useUnsentFundLedger(fund.id, load);
  const { data: book, filtering: waiting, status, reload, retry, more, moreStatus } = usePages(initial, source.load, fundFiltersToQuery(asked));
  const refresh = useRef(reload);
  useEffect(() => refresh.current(), []);
  const shownWith = useRef(source.key);
  useEffect(() => {
    if (shownWith.current === source.key) return;
    shownWith.current = source.key;
    reload();
  }, [source.key, reload]);
  const kept = useMemo(() => ({ id: fund.id, name: fund.name, active: fund.active, kind: fund.kind ?? 'REGULAR' }), [fund.id, fund.name, fund.active, fund.kind]);
  useKeepFundCopy(kept, book, canWrite);
  const catalog = useMemo(() => [{ ...kept, restricted: false }], [kept]);
  const [mode, setMode] = useState<Mode>({ kind: 'new' });
  const [values, setValues] = useState<OutflowInput>(EMPTY(today));
  const [message, setMessage] = useState<Message | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [newId, setNewId] = useState<string>();
  const canRecord = canWrite && fund.active;
  const current = status === 'ready';
  const { balance, negative, movementCount } = book;
  const { rows, total } = book.page;
  const { listed, further, shown, apartId } = placeSaved(rows, book.saved);
  const highlighted = apartId ?? newId;
  const range = activeRange(book.filters);
  const filtered = Boolean(range.from || range.to || book.filters.sides?.length);

  const setFilters = (next: FundLedgerFilters) => {
    const query = fundFiltersToQuery(next);
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const clear = () => setFilters({});
  const filters: Filter[] = [
    {
      key: 'dates',
      label: 'Fechas',
      type: 'dates',
      range: { from: asked.from, to: asked.to },
      today,
      onChange: (next) => setFilters({ sides: asked.sides, ...next }),
    },
    {
      key: 'sides',
      label: 'Entra o sale',
      type: 'options',
      options: FUND_SIDES.map((side) => ({ value: side.id, label: side.label })),
      selected: asked.sides ?? [],
      multiple: true,
      direct: true,
      sheet: 'chips',
      onChange: (sides) => setFilters({ ...asked, sides: sides as FundSide[] }),
    },
  ];
  const filterBar = (besideTitle?: ReactNode) => (
    <FilterBar
      title="Movimientos"
      titleId="fund-movements"
      groupLabel="Filtros del libro del fondo"
      sheetTitle="Filtrar el libro del fondo"
      filters={filters}
      shown={shown}
      total={total}
      noun={MOVEMENTS}
      waiting={waiting}
      onClear={clear}
      besideTitle={besideTitle}
    />
  );
  const startNew = () => {
    setMode({ kind: 'new' });
    setValues(EMPTY(today));
  };
  const open = (next: Mode, input: OutflowInput) => {
    setMode(next);
    setValues(input);
    setMessage(null);
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    formRef.current?.querySelector<HTMLInputElement>('input[name="amount"]')?.focus({ preventScroll: true });
  };
  const record = () => {
    if (mode.kind === 'edit') startNew();
    setMessage(null);
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    formRef.current?.querySelector<HTMLInputElement>('input[name="concept"]')?.focus({ preventScroll: true });
  };
  const saved = (state: FormState, edited: boolean) => {
    const warnings = state.warnings ?? [];
    setMessage(
      warnings.length > 0
        ? { text: warnings.join(' '), warning: true }
        : { text: state.unsent ? <UnsentSaved /> : edited ? 'Se corrigió la salida.' : 'Se registró la salida.', warning: false },
    );
    startNew();
    setNewId(state.savedId);
    reload(state.savedId);
  };
  const daySection = (day: LedgerDay<FundLedgerRow>, headingId: string) => (
    <section key={headingId} aria-labelledby={headingId} className="flex flex-col gap-1 @min-[40rem]:gap-0 @min-[40rem]:border-b @min-[40rem]:border-border @min-[40rem]:last:border-b-0">
      <h3 id={headingId} className="font-sans text-xs font-semibold tracking-[.05em] text-muted-foreground uppercase @min-[40rem]:sr-only">
        {dayTitle(day.date, today)}
      </h3>
      <ul className="rounded-xl border border-border bg-card @min-[40rem]:rounded-none @min-[40rem]:border-0">
        {day.rows.map((row) => (
          <Movement
            key={row.id}
            row={row}
            fundId={fund.id}
            canWrite={canWrite}
            canRecord={canRecord}
            actions={actions}
            linkQuery={fundEntryQuery(fund.id, asked)}
            highlighted={row.id === highlighted}
            onRepeat={() => open({ kind: 'new' }, repeatOutflow(row, today))}
            onEdit={() => open({ kind: 'edit', outflowId: row.id }, outflowInput(row))}
            onDeleted={() => {
              setMessage({ text: 'Se borró la salida.', warning: false });
              if (mode.kind === 'edit' && mode.outflowId === row.id) startNew();
              reload(newId);
            }}
          />
        ))}
      </ul>
    </section>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 md:pt-8 md:pb-12">
      <Link href="/fondos" className="inline-flex h-11 items-center gap-1 text-sm font-medium text-primary hover:underline sm:h-9">
        <ChevronLeft aria-hidden="true" className="size-4" />
        Fondos
      </Link>
      <h1 className="text-[28px] leading-[34px] font-semibold break-words md:text-[32px] md:leading-10">{fund.name}</h1>
      <p className="mt-1 text-muted-foreground">Libro del fondo: lo que entra por el reparto y lo que sale con cada salida.</p>

      {current && (
        <Card className="mt-5 flex flex-wrap items-center gap-3 p-4">
          <div className="flex flex-1 flex-col lg:flex-row lg:items-baseline lg:justify-between">
            <span className="text-sm font-medium text-muted-foreground">Saldo del fondo</span>
            <span className={cn('font-serif text-[28px] font-semibold tabular-nums', negative && 'text-destructive')}>{formatPesos(balance)}</span>
          </div>
          {canRecord && (
            <Button type="button" className="lg:hidden" onClick={record}>
              Registrar salida
            </Button>
          )}
        </Card>
      )}
      {current && negative && (
        <Alert variant="destructive" className="mt-3">
          El fondo quedó en negativo. Revise las salidas.
        </Alert>
      )}
      {canWrite && !fund.active && (
        <Alert variant="info" className="mt-3">
          Este fondo está desactivado: reactívelo en Fondos para registrar o corregir salidas.
        </Alert>
      )}

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <ListSection titleId="fund-movements">
            {!current || (movementCount === 0 && !waiting) ? (
              <>
                <h2 id="fund-movements" className="text-lg font-semibold md:border-b md:border-border md:px-4 md:py-3">
                  Movimientos
                </h2>
                {current ? (
                  <p className="px-4 py-8 text-center text-[15px] text-muted-foreground">Este fondo todavía no tiene movimientos.</p>
                ) : (
                  <div className="md:p-4">
                    <NotLoaded reloading={{ status, retry }} what="los movimientos" detail="Lo que ya registró está guardado." />
                  </div>
                )}
              </>
            ) : (
              <>
                {downloadable ? (
                  <TableDownload
                    href={withQuery(`/fondos/${fund.id}/descargar`, fundFiltersToQuery(asked))}
                    fileName={`${fund.name}.xlsx`}
                    disabled={waiting || total === 0}
                    print={print && (() => print(fundFiltersToQuery(asked)))}
                  >
                    {filterBar}
                  </TableDownload>
                ) : (
                  filterBar()
                )}
                {total === 0 && !waiting ? (
                  <NoResults title="Ningún movimiento del fondo coincide con los filtros." onClear={clear} />
                ) : (
                  <div className="@container">
                    <div className="@min-[40rem]:overflow-hidden @min-[40rem]:rounded-xl @min-[40rem]:border @min-[40rem]:border-border @min-[40rem]:bg-card md:@min-[40rem]:rounded-none md:@min-[40rem]:border-0">
                      <div
                        aria-hidden="true"
                        className={cn('hidden border-b border-border px-4 py-2.5 text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase @min-[40rem]:grid', COLUMNS, canWrite && WITH_ACTIONS)}
                      >
                        <span>Fecha</span>
                        <span>Concepto</span>
                        <span className="text-right">Entra</span>
                        <span className="text-right">Sale</span>
                        <span className="text-right">Saldo</span>
                        {canWrite && <span>Acciones</span>}
                      </div>
                      <div aria-busy={waiting} className={cn('flex flex-col gap-4 md:p-3 @min-[40rem]:gap-0 @min-[40rem]:p-0', waiting && 'opacity-60')}>
                        {ledgerByDay([...listed].reverse()).map((day) => daySection(day, `fund-day-${day.date}`))}
                        {further && (
                          <>
                            <p className="text-center text-sm text-muted-foreground @min-[40rem]:border-b @min-[40rem]:border-border @min-[40rem]:px-3 @min-[40rem]:py-3">
                              {gapNote(further.skipped, MOVEMENTS)}
                            </p>
                            {daySection(ledgerByDay([further.row])[0], 'fund-further-day')}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {!waiting && (
                  <LoadMore
                    shown={shown}
                    total={total}
                    noun={MOVEMENTS}
                    filtered={filtered}
                    status={moreStatus}
                    onMore={more}
                    className="md:border-t md:border-border md:px-4 md:py-4"
                  />
                )}
              </>
            )}
          </ListSection>
        </div>
        {canRecord && (
          <OutflowForm
            fundId={fund.id}
            funds={catalog}
            today={today}
            mode={mode}
            values={values}
            onValues={setValues}
            onCancel={startNew}
            onSaved={saved}
            onEarlier={() => reload()}
            actions={actions}
            formRef={formRef}
          />
        )}
      </div>

      {message && (
        <Toast variant={message.warning ? 'warning' : 'default'} onClose={() => setMessage(null)}>
          {message.text}
        </Toast>
      )}
    </main>
  );
}
