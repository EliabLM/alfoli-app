'use client';

import { Fragment, useActionState, useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { formatPesos, groupPesos } from '@/domain/money';
import type { OpeningSheet } from '@/domain/opening-balance';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { INITIAL_FORM_STATE } from '../form-state';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { saveOpeningBalancesAction } from './actions';
import { Block } from './block';
import { TAB_BLOCK } from './part-tabs';
import { typed } from './real-money-section';

// The opening balances (Saldos iniciales) of the first reconciliation. A card
// per fund on a phone; where there is room, the same groups line up as a table
// of funds by accounts.

const key = (fundId: string, accountId: string) => `${fundId}:${accountId}`;

/** What the fields show for what is saved; empty where a fund holds nothing. */
function savedValues(sheet: OpeningSheet): Record<string, string> {
  return Object.fromEntries(
    sheet.lines.flatMap((line) =>
      sheet.accounts.map((account) => {
        const amount = line.balances[account.id]!;
        return [key(line.fundId, account.id), amount ? typed(amount) : ''];
      }),
    ),
  );
}

/** The columns of the table: the fund, one per account and the total of the fund. */
const columns = (sheet: OpeningSheet) =>
  ({ '--columns': `minmax(7rem,1.2fr) repeat(${sheet.accounts.length}, minmax(6rem,1fr)) minmax(7rem,auto)` }) as CSSProperties;

const ROW = '@2xl:grid-cols-(--columns) @2xl:items-center @2xl:gap-3';

/**
 * Every fund with what it held in each account, and the totals. `cell` draws
 * one amount: a field for the treasurer, the figure for a pastor.
 */
function Sheet({
  sheet,
  cell,
  totals,
}: {
  sheet: OpeningSheet;
  cell: (line: OpeningSheet['lines'][number], account: OpeningSheet['accounts'][number]) => ReactNode;
  /** False while the saved figures are not the ones on screen. */
  totals: boolean;
}) {
  const id = useId();
  return (
    <div className="@container">
      <div style={columns(sheet)} className="space-y-3 @2xl:space-y-0 @2xl:overflow-x-auto">
        <div
          aria-hidden
          className={`hidden border-b border-border pb-2 text-xs font-semibold text-muted-foreground uppercase @2xl:grid ${ROW}`}
        >
          <span>Fondo</span>
          {sheet.accounts.map((account) => (
            <span key={account.id} className="min-w-0 text-right break-words">
              {account.name}
            </span>
          ))}
          <span className="text-right">Total del fondo</span>
        </div>
        {sheet.lines.map((line) => (
          <div
            key={line.fundId}
            role="group"
            aria-labelledby={`${id}-${line.fundId}`}
            className={`grid min-w-0 grid-cols-2 gap-3 rounded-lg border border-border p-3 @2xl:rounded-none @2xl:border-0 @2xl:border-b @2xl:px-0 @2xl:py-2 ${ROW}`}
          >
            <p id={`${id}-${line.fundId}`} className="col-span-2 min-w-0 text-sm font-semibold break-words @2xl:col-span-1">
              {line.name}
            </p>
            {sheet.accounts.map((account) => (
              <Fragment key={account.id}>{cell(line, account)}</Fragment>
            ))}
            {totals && (
              <p className="col-span-2 flex justify-between gap-3 text-sm @2xl:col-span-1 @2xl:justify-end">
                <span className="text-muted-foreground @2xl:sr-only">Total del fondo</span>
                <span data-testid="fund-total" className="font-bold tabular-nums">
                  {formatPesos(line.total)}
                </span>
              </p>
            )}
          </div>
        ))}
        {totals && (
          <div className={`grid gap-1 pt-1 text-sm @2xl:pt-3 ${ROW}`}>
            <span aria-hidden className="hidden font-semibold @2xl:block">
              Total
            </span>
            {sheet.accounts.map((account) => (
              <p key={account.id} className="flex min-w-0 justify-between gap-3 @2xl:justify-end">
                <span className="min-w-0 break-words @2xl:sr-only">En {account.name}</span>
                <span className="font-bold tabular-nums">{formatPesos(sheet.totals.byAccount[account.id]!)}</span>
              </p>
            ))}
            <p className="flex items-baseline justify-between gap-3 @2xl:justify-end">
              <span className="font-medium @2xl:sr-only">Total</span>
              <span data-testid="opening-total" className="font-serif text-2xl font-bold tabular-nums @2xl:text-xl">
                {formatPesos(sheet.totals.total)}
              </span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function OpeningForm({
  reconciliationId,
  meetingDate,
  sheet,
  reloading,
  onSaved,
  onUnsaved,
}: {
  reconciliationId: string;
  meetingDate: string;
  sheet: OpeningSheet;
  reloading: Reloading;
  onSaved: () => void;
  onUnsaved: (unsaved: boolean) => void;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveOpeningBalancesAction, INITIAL_FORM_STATE);
  const stored = savedValues(sheet);
  const [values, setValues] = useState(stored);
  const [date, setDate] = useState(sheet.date ?? meetingDate);
  const [saved, setSaved] = useState(false);

  const unsaved =
    Object.keys(stored).some((field) => (values[field] ?? '') !== stored[field]) || (sheet.date !== null && date !== sheet.date);

  useEffect(() => {
    if (!state.done) return;
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
  useEffect(() => onUnsaved(unsaved), [unsaved, onUnsaved]);
  // Without the new figures, what was just saved still differs from the old ones.
  const dirty = unsaved && !(saved && reloading.status !== 'ready');

  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <div className="space-y-1.5 sm:max-w-56">
        <Label htmlFor={`${id}-date`}>Fecha de los saldos</Label>
        <Input id={`${id}-date`} name="date" type="date" max={meetingDate} value={date} onChange={(event) => setDate(event.target.value)} />
        <p className="text-sm text-muted-foreground">La de la última reunión en el libro de papel.</p>
      </div>
      <Sheet
        sheet={sheet}
        totals={reloading.status === 'ready'}
        cell={(line, account) => {
          const field = key(line.fundId, account.id);
          return (
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={`${id}-${field}`} className="break-words @2xl:sr-only">
                {account.name}
              </Label>
              <Input
                id={`${id}-${field}`}
                name={`balance:${field}`}
                aria-label={`${line.name} en ${account.name}`}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                className="text-right tabular-nums"
                value={values[field] ?? ''}
                onChange={(event) => {
                  setSaved(false);
                  setValues((current) => ({ ...current, [field]: groupPesos(event.target.value) }));
                }}
              />
            </div>
          );
        }}
      />
      <NotLoaded reloading={reloading} what="los saldos iniciales" />
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar saldos iniciales'}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {pending ? '' : dirty ? 'Hay cambios sin guardar' : saved ? 'Guardado' : ''}
        </p>
      </div>
    </form>
  );
}

/** What each fund held in each account. A pastor reads the same figures, without the fields. */
export function OpeningSection({
  reconciliationId,
  meetingDate,
  sheet,
  canWrite,
  reloading,
  onSaved,
  onUnsaved,
}: {
  reconciliationId: string;
  meetingDate: string;
  sheet: OpeningSheet;
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
  onUnsaved: (unsaved: boolean) => void;
}) {
  return (
    <Block
      title="Saldos iniciales"
      className={TAB_BLOCK}
      hint="Solo en la primera conciliación. Lo que quedó en cada fondo, en cada cuenta, al terminar la última reunión en papel. Deje vacío lo que no tenga plata."
    >
      {canWrite ? (
        <OpeningForm
          reconciliationId={reconciliationId}
          meetingDate={meetingDate}
          sheet={sheet}
          reloading={reloading}
          onSaved={onSaved}
          onUnsaved={onUnsaved}
        />
      ) : reloading.status !== 'ready' ? (
        <NotLoaded reloading={reloading} what="los saldos iniciales" />
      ) : sheet.totals.total === 0n ? (
        <p className="text-sm text-muted-foreground">El tesorero todavía no ha anotado los saldos.</p>
      ) : (
        <Sheet
          sheet={sheet}
          totals
          cell={(line, account) => (
            <p className="flex min-w-0 justify-between gap-3 text-sm @2xl:justify-end">
              <span className="min-w-0 break-words text-muted-foreground @2xl:sr-only">{account.name}</span>
              <span className="tabular-nums">{line.balances[account.id] ? formatPesos(line.balances[account.id]!) : '—'}</span>
            </p>
          )}
        />
      )}
    </Block>
  );
}
