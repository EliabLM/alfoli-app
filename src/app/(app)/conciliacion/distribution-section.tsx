'use client';

import Link from 'next/link';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Check, Plus, Split, Trash2, Wallet, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { SavedToast } from '@/components/ui/toast';
import {
  accountToSplit,
  conceptMissing,
  defaultMinistryId,
  distributionSheet,
  partAmount,
  type AccountLeft,
  type DistributionLine,
  type DistributionLineInput,
  type DistributionSheet,
} from '@/domain/distribution';
import { formatPesos, groupPesos } from '@/domain/money';
import { cn } from '@/lib/utils';
import type { DistributionLineItem, OpenDistribution } from '@/server/treasury';
import { createFundAction } from '../fondos/actions';
import { CreateFundDialog, type CreatedFund } from '../fondos/create-fund-dialog';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { saveDistributionAction } from './actions';
import { Block } from './block';

// The step Reparto of the reconciliation, as the Design of spec 156: what is
// left of the fund General follows every line as it is typed, a strip at the
// top of a phone and a panel at the side from xl up. A line can be divided
// between accounts, and an overdrawn one is warned about in amber, without
// blocking anything (issue 166). The treasurer's lines live here and are saved
// by themselves after each change; the figures of the book come from the
// server. The money is added up by the domain. The line of the tithe of tithes
// says how its proposal was worked out and offers it again once the amount
// differs (issue 167).

/** A part as the treasurer types it; its key only lives on the screen, so changing its account keeps the same fields. */
type DraftPart = DistributionLineInput['parts'][number] & { key: string };

type DraftLine = Omit<DistributionLine, 'parts'> & {
  parts: DraftPart[];
};

const draftPart = (accountId: string, amount = ''): DraftPart => ({ key: crypto.randomUUID(), accountId, amount });

/** The lines as the server takes them, without the keys of the screen. */
const toInput = (lines: readonly DraftLine[]): DistributionLineInput[] =>
  lines.map((line) => ({ ...line, parts: line.parts.map(({ accountId, amount }) => ({ accountId, amount })) }));

/** An amount as the field writes it: 1.200.000; empty for zero, so the treasurer types over nothing. */
const typed = (cents: bigint) => (cents === 0n ? '' : formatPesos(cents).replace('$', ''));

const toDraft = (lines: readonly DistributionLine[]): DraftLine[] =>
  lines.map((line) => ({
    ...line,
    parts: line.parts.map((part) => draftPart(part.accountId, typed(part.amount))),
  }));

/** What the lines hold, without their ids: the template gets new ones on every load. */
const contentOf = (lines: readonly DistributionLine[]) =>
  JSON.stringify(
    lines.map(({ lineItemId, concept, ministryId, parts }) => [
      lineItemId,
      concept,
      ministryId,
      parts.map((part) => [part.accountId, String(part.amount)]),
    ]),
  );

/**
 * The lines as the treasurer has them. Until they change something, and while
 * nothing is saved, they follow the template of the server: the proposal of the
 * tithe of tithes moves with the count (issue 167).
 */
function useDraftLines({ lines: fromServer, saved }: OpenDistribution) {
  const [lines, setLines] = useState(() => toDraft(fromServer));
  const [touched, setTouched] = useState(false);
  const [seen, setSeen] = useState(fromServer);
  if (fromServer !== seen) {
    setSeen(fromServer);
    if (!touched && !saved && contentOf(fromServer) !== contentOf(seen)) setLines(toDraft(fromServer));
  }
  return { lines, setLines, keep: () => setTouched(true) };
}

/** How the proposal of the tithe of tithes was worked out, and the way back to it. */
function TitheProposal({ tithes, proposal, total, onUse }: { tithes: bigint; proposal: bigint; total: bigint; onUse: () => void }) {
  return (
    <div className="space-y-1.5 text-sm text-muted-foreground">
      <p>Propuesto: 10 % de los diezmos ({formatPesos(tithes)}), truncado a miles.</p>
      {total !== proposal && (
        <Button type="button" variant="outline" size="sm" onClick={onUse}>
          Usar {formatPesos(proposal)}
        </Button>
      )}
    </div>
  );
}

const inCents = (line: DraftLine) => ({
  ...line,
  parts: line.parts.map((part) => ({
    accountId: part.accountId,
    amount: partAmount(part.amount),
  })),
});

/** The columns of the table of lines on a very wide screen (2xl): line item, concept, accounts and amounts, total and remove. */
const TABLE_COLUMNS = '2xl:grid-cols-[10rem_minmax(0,1fr)_19.5rem_6.5rem_2.75rem] 2xl:gap-x-3';

/** A badge that breaks its text in lines inside its column when the name it carries is long (issue 244). */
const WRAPPING_BADGE = 'max-w-full whitespace-normal text-left [overflow-wrap:anywhere]';

const OFFLINE = 'No pudimos guardar el reparto. Revise la conexión a internet; lo que cambie se guarda al volver.';

type Saving = { state: 'idle' | 'saving' | 'saved' } | { state: 'failed'; error: string };

/** Saves the lines a moment after the last change, one save at a time, always the latest lines. */
function useAutosave(reconciliationId: string, saved: boolean, delay: number) {
  const [saving, setSaving] = useState<Saving>({
    state: saved ? 'saved' : 'idle',
  });
  const latest = useRef<DraftLine[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  const again = useRef(false);
  // The save on its way, and whether the last one went through.
  const running = useRef<Promise<void>>(Promise.resolve());
  const lastOk = useRef(true);

  function flush(): Promise<void> {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!latest.current) return Promise.resolve();
    if (inFlight.current) {
      again.current = true;
      return running.current;
    }
    inFlight.current = true;
    const lines = latest.current;
    running.current = (async () => {
      setSaving({ state: 'saving' });
      try {
        const result = await saveDistributionAction({ reconciliationId, lines: toInput(lines) });
        lastOk.current = !result.error;
        setSaving(result.error ? { state: 'failed', error: result.error } : { state: 'saved' });
      } catch {
        lastOk.current = false;
        setSaving({ state: 'failed', error: OFFLINE });
      } finally {
        inFlight.current = false;
      }
      if (again.current) {
        again.current = false;
        await flush();
      }
    })();
    return running.current;
  }

  // Leaving the screen, hiding the page or closing the tab with a change still
  // waiting saves it at once: the browser may not wait for the delay.
  const pending = useRef(flush);
  pending.current = flush;
  useEffect(() => {
    const now = () => {
      if (timer.current) void pending.current();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') now();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', now);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', now);
      now();
    };
  }, []);

  function schedule(lines: DraftLine[]) {
    latest.current = lines;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void pending.current(), delay);
  }

  /** Saves at once what is waiting or failed, and waits for the save on its way: true if everything is saved. */
  async function settle() {
    if (timer.current || !lastOk.current) await pending.current();
    else await running.current;
    return lastOk.current;
  }

  return { saving, schedule, settle, retry: () => void flush() };
}

function typeText(item: DistributionLineItem | undefined) {
  if (!item) return '';
  return item.type === 'TRANSFER' ? `Traslado a ${item.toFundName ?? 'un fondo'}` : 'Pago';
}

function conceptPlaceholder(item: DistributionLineItem) {
  if (item.kind === 'OTHER_EXPENSES') return 'Obligatorio: ¿para qué es?';
  if (item.kind === 'PAYROLL') return 'Cargo y nombre';
  return 'Concepto';
}

/** What is left in an account, or how much it is missing when the lines overdraw it. */
function leftText(sheet: DistributionSheet, account: AccountLeft) {
  const overdraft = sheet.overdrafts.find((candidate) => candidate.accountId === account.accountId);
  return overdraft ? `Faltan ${formatPesos(overdraft.missing)}` : formatPesos(account.left);
}

/**
 * What is left in all and in each account, and the warnings of the overdrawn
 * ones. On a phone the figures are a strip that stays at the top, with the
 * warnings under it; from xl up, both make the panel at the side.
 */
function LeftPanel({ sheet }: { sheet: DistributionSheet }) {
  return (
    <div className="contents xl:sticky xl:top-4 xl:col-start-2 xl:row-start-1 xl:block xl:space-y-3 xl:rounded-xl xl:border xl:border-border xl:bg-card xl:p-4">
      <section
        aria-label="Lo que queda"
        className="sticky top-0 z-10 -mx-4 space-y-2 border-b border-border bg-card px-4 py-2.5 sm:-mx-5 sm:px-5 xl:static xl:mx-0 xl:space-y-3 xl:border-0 xl:p-0"
      >
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
            <span>Queda del fondo General</span>
            <span className="tabular-nums">de {formatPesos(sheet.available)}</span>
          </div>
          <b
            data-testid="left"
            className={cn('block font-serif text-2xl font-bold tabular-nums xl:text-3xl', sheet.left < 0n && 'text-warning')}
          >
            {formatPesos(sheet.left)}
          </b>
        </div>
        <ul className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] xl:flex-col xl:gap-3 xl:overflow-visible">
          {sheet.accounts.map((account) => {
            const over = sheet.overdrafts.some((overdraft) => overdraft.accountId === account.accountId);
            return (
              <li
                key={account.accountId}
                className={cn(
                  'flex flex-none flex-col rounded-lg px-2.5 py-1.5 text-xs shadow-[inset_0_0_0_1px_var(--border)] xl:flex-auto xl:p-0 xl:text-sm xl:shadow-none',
                  over && 'bg-warning-soft text-warning shadow-[inset_0_0_0_1px_var(--warning)] xl:bg-transparent',
                )}
              >
                <span className="flex flex-col xl:flex-row xl:items-baseline xl:justify-between xl:gap-3">
                  <span className={cn(!over && 'text-muted-foreground')}>
                    <span className="hidden xl:inline">Queda en </span>
                    {account.name}
                  </span>
                  <b data-testid={`left-${account.accountId}`} className={cn('text-[15px] whitespace-nowrap tabular-nums', account.left < 0n && 'text-warning')}>
                    {leftText(sheet, account)}
                  </b>
                </span>
                <span className="hidden xl:contents">
                  <Bar used={account.distributed} of={account.available} />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Repartido {formatPesos(account.distributed)} de {formatPesos(account.available)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="hidden text-xs text-muted-foreground xl:block">
          Disponible: el saldo del fondo General en cada cuenta, ya descontados los gastos sueltos del libro.
        </p>
      </section>
      {sheet.overdrafts.map((overdraft) => (
        <Alert key={overdraft.accountId} variant="warning" role="status" data-testid="overdraft">
          {overdraft.message} No impide cerrar.
        </Alert>
      ))}
    </div>
  );
}

function Bar({ used, of }: { used: bigint; of: bigint }) {
  const over = used > of;
  const percent = over || of <= 0n ? (used > 0n ? 100 : 0) : Number((used * 100n) / of);
  return (
    <span aria-hidden="true" className="my-1 block h-1.5 rounded-full bg-muted">
      <span className={cn('block h-1.5 rounded-full', over ? 'bg-warning' : 'bg-primary')} style={{ width: `${percent}%` }} />
    </span>
  );
}

/**
 * The fund just created from the distribution (issue 174) waits here until the
 * reconciliation brings its line item back; then `onLineItem` runs, once.
 */
function useNewFund(lineItems: readonly DistributionLineItem[], onLineItem: (item: DistributionLineItem, fundName: string) => void) {
  const [waiting, setWaiting] = useState<CreatedFund | null>(null);
  const item = waiting && lineItems.find((candidate) => candidate.active && candidate.toFundId === waiting.id);
  useEffect(() => {
    if (!waiting || !item) return;
    setWaiting(null);
    onLineItem(item, waiting.name);
    // `onLineItem` is a fresh function each render; only the arrival of the line item counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, item]);
  return setWaiting;
}

/** The distribution (Reparto) of the open reconciliation (spec 156, issue 164). A pastor reads it, without forms. */
export function DistributionSection({
  reconciliationId,
  distribution,
  canWrite,
  reloading,
  onFundCreated,
  saveDelay = 600,
  beforeClose,
}: {
  reconciliationId: string;
  distribution: OpenDistribution;
  canWrite: boolean;
  /** Whether the reconciliation could be loaded again after the last change. */
  reloading: Reloading;
  /** Asks for the reconciliation again: it brings the line item of the fund just created. */
  onFundCreated: () => void;
  /** How long it waits after the last change before saving. */
  saveDelay?: number;
  /** Where the section leaves how to save at once what is waiting, before the reconciliation closes. */
  beforeClose?: RefObject<(() => Promise<boolean>) | null>;
}) {
  const id = useId();
  const { available, lineItems, ministries, accounts, fromPrevious, saved } = distribution;
  const { lines, setLines, keep } = useDraftLines(distribution);
  const [ministryOpen, setMinistryOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [addMissing, setAddMissing] = useState(false);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const [creatingFund, setCreatingFund] = useState(false);
  // The lines of the funds created in this visit, to point them out.
  const [newFundLines, setNewFundLines] = useState<readonly string[]>([]);
  const { saving, schedule, settle, retry } = useAutosave(reconciliationId, saved, saveDelay);
  // Closing the reconciliation first saves the last change: the close must not win the race (issue 165).
  const settleNow = useRef(settle);
  settleNow.current = settle;
  useEffect(() => {
    if (!beforeClose) return;
    beforeClose.current = () => settleNow.current();
    return () => {
      beforeClose.current = null;
    };
  }, [beforeClose]);

  const itemOf = (lineItemId: string) => lineItems.find((item) => item.id === lineItemId);
  const accountName = (accountId: string) => accounts.find((account) => account.id === accountId)?.name ?? '';
  const activeMinistries = ministries.filter((ministry) => ministry.active);
  // With only Administración there is nothing to choose (grill of 9-dec).
  const choosesMinistry = activeMinistries.length > 1;
  const cash = accounts.find((account) => account.kind === 'CASH' && account.active) ?? accounts.find((account) => account.active);
  const sheet = distributionSheet(available, lines.map(inCents));
  // The tithe of tithes has one line per distribution: it is not offered while it is there (issue 228).
  const addable = lineItems.filter(
    (item) => item.active && !(item.kind === 'TITHE_OF_TITHES' && lines.some((line) => line.lineItemId === item.id)),
  );

  function change(next: DraftLine[]) {
    keep();
    setLines(next);
    schedule(next);
  }

  const update = (lineId: string, fn: (line: DraftLine) => DraftLine) =>
    change(lines.map((line) => (line.id === lineId ? fn(line) : line)));
  const updateParts = (lineId: string, fn: (parts: DraftLine['parts']) => DraftLine['parts']) =>
    update(lineId, (was) => ({ ...was, parts: fn(was.parts) }));
  const updatePart = (lineId: string, index: number, changes: Partial<DraftLine['parts'][number]>) =>
    updateParts(lineId, (parts) => parts.map((part, at) => (at === index ? { ...part, ...changes } : part)));
  const say = (text: string) => setToast({ key: Date.now(), text });

  /**
   * Adds a line of a line item in zero and in Efectivo, without touching the
   * others: at the end, except the tithe of tithes, which is the first one.
   */
  function insertLine(item: DistributionLineItem) {
    const line: DraftLine = {
      id: crypto.randomUUID(),
      lineItemId: item.id,
      concept: '',
      ministryId: defaultMinistryId(item, ministries),
      parts: cash ? [draftPart(cash.id)] : [],
    };
    change(item.kind === 'TITHE_OF_TITHES' ? [line, ...lines] : [...lines, line]);
    return line.id;
  }

  function addLine() {
    const item = addable.find((candidate) => candidate.id === adding);
    if (!item) {
      setAddMissing(true);
      return;
    }
    insertLine(item);
    setAdding('');
    say(`Se agregó una línea de «${item.name}».`);
  }

  const awaitNewFund = useNewFund(lineItems, (item, fundName) => {
    const lineId = insertLine(item);
    setNewFundLines((was) => [...was, lineId]);
    say(`Se creó el fondo «${fundName}». Su línea quedó en el reparto en $0; lo ya llenado sigue igual.`);
  });

  function removeLine(line: DraftLine, label: string) {
    change(lines.filter((other) => other.id !== line.id));
    say(`Se quitó «${label}» de este reparto.`);
  }

  const intro = saved
    ? 'Se guarda solo con cada cambio, mientras la conciliación siga abierta.'
    : fromPrevious
      ? 'Sale lleno con el último reparto cerrado. Cambie lo que sea distinto esta quincena; se guarda solo.'
      : 'Es el primer reparto: salen todos los rubros activos en cero. Llene lo de esta quincena; se guarda solo.';

  const current = reloading.status === 'ready';

  return (
    <Block
      anchor="reparto"
      title="Reparto"
      hint="Lo que deciden en la reunión con la plata del fondo General: cada línea es un pago o un traslado a un fondo."
    >
      <NotLoaded reloading={reloading} what="el reparto" detail="Lo que ya llenó está guardado." />
      {/* The lines stay in this component while it reloads: only what is drawn waits. */}
      {current && (
        <div className="flex flex-col gap-3 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-x-6 xl:gap-y-0 2xl:grid-cols-[minmax(0,1fr)_19rem]">
          <LeftPanel sheet={sheet} />

          <div className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
            {canWrite ? (
              <p className="text-sm text-muted-foreground">{intro}</p>
            ) : (
              <Alert variant="info">Usted ve el reparto en modo de solo lectura.</Alert>
            )}

            {lines.length === 0 && (
              <p className="text-sm text-muted-foreground">No hay líneas en el reparto.{canWrite && ' Agregue una abajo.'}</p>
            )}
            {lines.length > 0 && (
              // On a very wide screen the lines are the rows of a table, as in the Design: below, with the menu
              // and what is left at the side, five columns leave the concept no room.
              <div
                aria-hidden="true"
                data-testid="lines-header"
                className={cn('hidden px-3.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:grid', TABLE_COLUMNS)}
              >
                <span>Rubro</span>
                <span>Concepto</span>
                <span>Cuenta y monto</span>
                <span className="text-right">Total</span>
              </div>
            )}
            <ul aria-label="Líneas del reparto" className="space-y-3 2xl:space-y-2">
              {lines.map((line) => {
                const item = itemOf(line.lineItemId);
                const name = item?.name ?? '';
                const label = line.concept.trim() || name;
                const cents = inCents(line);
                const total = cents.parts.reduce((sum, part) => sum + part.amount, 0n);
                const missing = conceptMissing(cents, item);
                const ministry = ministries.find((candidate) => candidate.id === line.ministryId);
                const accountOptions = accounts.filter(
                  (account) => account.active || line.parts.some((part) => part.accountId === account.id),
                );
                const ministryOptions = ministries.filter((candidate) => candidate.active || candidate.id === line.ministryId);
                const divided = line.parts.length > 1;
                const splitInto = accountToSplit(line.parts, accounts);
                const isNewFund = newFundLines.includes(line.id);
                return (
                  <li
                    key={line.id}
                    role="group"
                    aria-label={line.concept.trim() ? `${name} · ${line.concept.trim()}` : name}
                    className={cn(
                      'relative flex flex-col gap-2.5 rounded-xl border p-3 sm:p-3.5',
                      isNewFund ? 'bg-new-row' : 'bg-card',
                      `2xl:grid ${TABLE_COLUMNS} 2xl:items-start 2xl:gap-y-1.5`,
                      missing ? 'border-destructive' : 'border-border',
                      total === 0n && !isNewFund && 'opacity-80',
                    )}
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pr-10 2xl:col-start-1 2xl:row-start-1 2xl:flex-col 2xl:flex-nowrap 2xl:items-start 2xl:pr-0 2xl:pt-2.5">
                      <b className="max-w-full text-[15px] [overflow-wrap:anywhere]">{name}</b>
                      <Badge variant={item?.type === 'TRANSFER' ? 'info' : 'restricted'} className={WRAPPING_BADGE}>
                        {typeText(item)}
                      </Badge>
                      {isNewFund && (
                        <Badge variant="reconciled" className={WRAPPING_BADGE}>
                          Fondo nuevo
                        </Badge>
                      )}
                    </div>
                    {canWrite && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-1.5 right-1.5 2xl:static 2xl:col-start-5 2xl:row-start-1 2xl:justify-self-end"
                        aria-label={`Quitar la línea ${label}`}
                        onClick={() => removeLine(line, label)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}

                    {canWrite ? (
                      <>
                        <div className="space-y-2.5 empty:hidden 2xl:col-start-2 2xl:row-start-1">
                          {item?.kind === 'TITHE_OF_TITHES' && (
                            <TitheProposal
                              tithes={distribution.tithes}
                              proposal={distribution.titheProposal}
                              total={total}
                              onUse={() =>
                                // In one account: the one of the first part.
                                updateParts(line.id, ([first]) => {
                                  const accountId = first?.accountId ?? cash?.id;
                                  if (!accountId) return [];
                                  return [{ ...(first ?? draftPart(accountId)), amount: typed(distribution.titheProposal) }];
                                })
                              }
                            />
                          )}
                          {item && item.kind !== 'TITHE_OF_TITHES' && (
                            <Input
                              aria-label={`Concepto de ${name}`}
                              aria-invalid={missing || undefined}
                              placeholder={conceptPlaceholder(item)}
                              value={line.concept}
                              onChange={(event) =>
                                update(line.id, (was) => ({
                                  ...was,
                                  concept: event.target.value,
                                }))
                              }
                            />
                          )}
                          {missing && (
                            <p role="alert" className="text-sm text-destructive">
                              Escriba el concepto: en Otros gastos es obligatorio.
                            </p>
                          )}
                        </div>
                        <div className="space-y-2 2xl:col-start-3 2xl:row-start-1 2xl:row-span-2">
                          {line.parts.map((part, index) => (
                            <div key={part.key} className="flex gap-1.5">
                              <Select
                                aria-label={divided ? `Cuenta de ${label}, parte ${index + 1}` : `Cuenta de ${label}`}
                                value={part.accountId}
                                className={cn('min-w-0 flex-1', divided && 'pr-1 pl-2')}
                                onChange={(event) => updatePart(line.id, index, { accountId: event.target.value })}
                              >
                                {/* A line has one part per account: the ones of its other parts are not offered. */}
                                {accountOptions
                                  .filter(
                                    (account) => account.id === part.accountId || !line.parts.some((other) => other.accountId === account.id),
                                  )
                                  .map((account) => (
                                    <option key={account.id} value={account.id}>
                                      {account.name}
                                    </option>
                                  ))}
                              </Select>
                              <label
                                className={cn(
                                  'flex h-11 flex-none items-center gap-1 rounded-lg border border-input bg-card focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/25',
                                  // A divided line gives some width to the button that removes the part.
                                  divided ? 'w-28 px-2' : 'w-36 px-3 2xl:w-32',
                                )}
                              >
                                <span aria-hidden="true" className="text-muted-foreground">
                                  $
                                </span>
                                <input
                                  aria-label={`Monto de ${label} en ${accountName(part.accountId)}`}
                                  inputMode="numeric"
                                  autoComplete="off"
                                  placeholder="0"
                                  value={part.amount}
                                  className="w-full min-w-0 bg-transparent text-right text-base tabular-nums outline-none"
                                  onChange={(event) =>
                                    updatePart(line.id, index, { amount: groupPesos(event.target.value, { allowZero: true }) })
                                  }
                                />
                              </label>
                              {divided && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="w-8 flex-none"
                                  aria-label={`Quitar la parte de ${accountName(part.accountId)}`}
                                  onClick={() => updateParts(line.id, (was) => was.filter((_, at) => at !== index))}
                                >
                                  <X aria-hidden="true" />
                                </Button>
                              )}
                            </div>
                          ))}
                          <div className="flex flex-wrap items-center justify-between gap-2 empty:hidden">
                            {splitInto && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="px-2 text-primary"
                                onClick={() => updateParts(line.id, (was) => [...was, draftPart(splitInto.id)])}
                              >
                                <Split aria-hidden="true" />
                                Dividir
                              </Button>
                            )}
                            {divided && (
                              // The table has its own column for the total.
                              <p data-testid="line-total-parts" className="ml-auto text-sm 2xl:hidden">
                                Total de la línea <b className="tabular-nums">{formatPesos(total)}</b>
                              </p>
                            )}
                          </div>
                        </div>
                        <b className="hidden text-right tabular-nums 2xl:col-start-4 2xl:row-start-1 2xl:block 2xl:pt-2.5">
                          {formatPesos(total)}
                        </b>
                        <div className="space-y-2 empty:hidden 2xl:col-start-2 2xl:row-start-2">
                          {item?.type === 'PAYMENT' &&
                            choosesMinistry &&
                            (ministryOpen === line.id ? (
                              <label className="block space-y-1.5 text-sm font-medium">
                                <span>Ministerio</span>
                                <Select
                                  value={line.ministryId ?? ''}
                                  onChange={(event) => {
                                    update(line.id, (was) => ({
                                      ...was,
                                      ministryId: event.target.value,
                                    }));
                                    setMinistryOpen(null);
                                  }}
                                >
                                  {ministryOptions.map((option) => (
                                    <option key={option.id} value={option.id}>
                                      {option.name}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                            ) : (
                              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                                <span>Ministerio: {ministry?.name ?? ''}</span>
                                <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => setMinistryOpen(line.id)}>
                                  Cambiar
                                </Button>
                              </div>
                            ))}
                          {item?.kind === 'OTHER_EXPENSES' && (
                            <p className="text-sm text-muted-foreground">No pasa a la plantilla de la próxima reunión.</p>
                          )}
                          {total === 0n && (
                            <p className="text-sm text-muted-foreground">
                              En cero: no se registra ni sale en el acta, pero sigue en la plantilla.
                            </p>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex items-start justify-between gap-3 2xl:contents">
                        <div className="min-w-0 text-sm 2xl:contents">
                          {line.concept && (
                            <span className="block break-words 2xl:col-start-2 2xl:row-start-1 2xl:pt-2.5">{line.concept}</span>
                          )}
                          <span className="block text-muted-foreground 2xl:col-start-3 2xl:row-start-1 2xl:pt-2.5">
                            {cents.parts
                              .filter((part) => part.amount > 0n)
                              .map((part) => `${accountName(part.accountId)} ${formatPesos(part.amount)}`)
                              .join(' + ') || 'En cero'}
                          </span>
                        </div>
                        <b className="tabular-nums 2xl:col-start-4 2xl:row-start-1 2xl:pt-2.5 2xl:text-right">{formatPesos(total)}</b>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {canWrite && (
              <div className="space-y-1.5">
                <label htmlFor={`${id}-add`} className="block text-sm font-medium">
                  Agregar línea
                </label>
                <div className="flex flex-wrap gap-2">
                  <Select
                    id={`${id}-add`}
                    value={adding}
                    className="flex-1 basis-40"
                    onChange={(event) => {
                      setAdding(event.target.value);
                      setAddMissing(false);
                    }}
                  >
                    <option value="">Elija un rubro</option>
                    {addable.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {item.type === 'TRANSFER' ? ' · traslado' : ''}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" variant="outline" onClick={addLine}>
                    <Plus aria-hidden="true" />
                    Agregar
                  </Button>
                  <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setCreatingFund(true)}>
                    <Wallet aria-hidden="true" />
                    Crear fondo
                  </Button>
                </div>
                {addMissing && (
                  <p role="alert" className="text-sm text-destructive">
                    Elija el rubro de la línea nueva.
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Los rubros se crean en{' '}
                  <Link href="/rubros" className="font-medium underline">
                    Rubros
                  </Link>
                  .
                </p>
              </div>
            )}

            <section aria-labelledby={`${id}-totals`} className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
              <h4 id={`${id}-totals`} className="text-sm font-semibold">
                Totales
              </h4>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <dt>Disponible</dt>
                  <dd className="tabular-nums">{formatPesos(sheet.available)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Total repartido</dt>
                  <dd data-testid="distributed" className="tabular-nums">
                    {formatPesos(sheet.distributed)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-border pt-1 font-semibold">
                  <dt>Queda</dt>
                  <dd className={cn('tabular-nums', sheet.left < 0n && 'text-warning')}>{formatPesos(sheet.left)}</dd>
                </div>
              </dl>
              <ul className="space-y-2.5 text-sm xl:hidden">
                {sheet.accounts.map((account) => (
                  <li key={account.accountId}>
                    <span className="flex justify-between gap-3">
                      <span>Queda en {account.name}</span>
                      <span className={cn('tabular-nums', account.left < 0n && 'text-warning')}>{leftText(sheet, account)}</span>
                    </span>
                    <Bar used={account.distributed} of={account.available} />
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Repartido {formatPesos(account.distributed)} de {formatPesos(account.available)}
                    </span>
                  </li>
                ))}
              </ul>
              {canWrite && <SaveStatus saving={saving} retry={retry} />}
            </section>

            {canWrite && (
              <div className="space-y-1.5">
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <a href="#cerrar">Siguiente: cerrar la conciliación</a>
                </Button>
                <p className="text-sm text-muted-foreground">
                  Al cerrar, cada línea con monto pasa al libro con la fecha de la reunión. Lo que queda sigue en el fondo General.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {canWrite && (
        <CreateFundDialog
          open={creatingFund}
          onOpenChange={setCreatingFund}
          action={createFundAction}
          onCreated={(fund) => {
            // The template that comes back already has the new line item: its line is added below.
            keep();
            awaitNewFund(fund);
            onFundCreated();
          }}
        />
      )}
      {toast && (
        <SavedToast key={toast.key} onDone={() => setToast(null)}>
          {toast.text}
        </SavedToast>
      )}
    </Block>
  );
}

function SaveStatus({ saving, retry }: { saving: Saving; retry: () => void }) {
  if (saving.state === 'failed') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        <span>{saving.error}</span>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          Intentar de nuevo
        </Button>
      </div>
    );
  }
  const text = {
    idle: 'Se guarda solo con cada cambio.',
    saving: 'Guardando…',
    saved: 'Guardado · la conciliación sigue abierta',
  }[saving.state];
  return (
    <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
      {saving.state === 'saved' && <Check aria-hidden="true" className="size-4 text-primary" />}
      {text}
    </p>
  );
}
