'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { formatPesos } from '@/domain/money';
import { differenceLabel, realMoneySummary, type AccountDifference } from '@/domain/reconciliation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../form-state';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { AmountField } from '../libro/entry-form';
import { noteRealMoneyAction } from './actions';
import { Block } from './block';
import { TAB_BLOCK } from './part-tabs';

// The real money (Plata real) of the meeting against what the book says, as the
// Design (spec 155): a card per account on a phone; where there is room, the
// figures of the account and its form side by side.

export function DifferenceBadge({ difference }: { difference: bigint | null }) {
  const variant = difference === null ? 'unnoted' : difference === 0n ? 'reconciled' : difference < 0n ? 'negative' : 'pending';
  return (
    <Badge variant={variant} data-testid="difference" className="tabular-nums">
      {differenceLabel(difference)}
    </Badge>
  );
}

/** An amount as the amount field writes it: 480.000; empty when there is none. */
export const typed = (real: bigint | null) => (real === null ? '' : formatPesos(real).replace('$', ''));

function RealMoneyForm({ reconciliationId, line, onSaved }: { reconciliationId: string; line: AccountDifference; onSaved: () => void }) {
  const id = useId();
  const [state, action, pending] = useActionState(noteRealMoneyAction, INITIAL_FORM_STATE);
  const [amount, setAmount] = useState(typed(line.real));
  const [note, setNote] = useState(line.note ?? '');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!state.done) return;
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  const change = (set: (value: string) => void) => (value: string) => {
    setSaved(false);
    set(value);
  };

  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <input type="hidden" name="accountId" value={line.accountId} />
      <AmountField
        label={line.kind === 'CASH' ? 'Efectivo que tienen los pastores' : `Saldo de ${line.name}`}
        allowZero
        value={amount}
        onChange={change(setAmount)}
      />
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>Nota de la diferencia</Label>
        <Textarea
          id={`${id}-note`}
          name="note"
          rows={2}
          placeholder="Opcional: por qué no cuadra"
          value={note}
          onChange={(event) => change(setNote)(event.target.value)}
        />
      </div>
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar'}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {saved && !pending ? 'Guardado' : ''}
        </p>
      </div>
    </form>
  );
}

function AccountMoney({
  reconciliationId,
  line,
  canWrite,
  current,
  onSaved,
}: {
  reconciliationId: string;
  line: AccountDifference;
  canWrite: boolean;
  /** False while the saved figures are not the ones on screen. */
  current: boolean;
  onSaved: () => void;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-border p-3 sm:p-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] @2xl:items-start @2xl:gap-6"
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p id={id} className="min-w-0 text-sm font-semibold break-words">
            {line.name}
          </p>
          {!line.active && <Badge variant="unnoted">Desactivada con saldo</Badge>}
        </div>
        {!line.active && <p className="text-sm text-muted-foreground">Está desactivada pero tiene saldo; por eso aparece aquí.</p>}
        {current && (
          <dl className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
            <dt>Según el libro</dt>
            <dd data-testid="book-balance" className="text-right font-bold tabular-nums">
              {formatPesos(line.expected)}
            </dd>
            {!canWrite && (
              <>
                <dt>Plata real</dt>
                <dd className="text-right font-bold tabular-nums">{line.real === null ? '—' : formatPesos(line.real)}</dd>
              </>
            )}
            <dt>Diferencia</dt>
            <dd className="text-right">
              <DifferenceBadge difference={line.difference} />
            </dd>
          </dl>
        )}
      </div>
      {canWrite ? (
        <RealMoneyForm reconciliationId={reconciliationId} line={line} onSaved={onSaved} />
      ) : (
        current && line.note && <p className="text-sm break-words text-muted-foreground">{line.note}</p>
      )}
    </div>
  );
}

/** Each account against the book. A pastor sees the same figures and notes, without the forms. */
export function RealMoneySection({
  reconciliationId,
  differences,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  differences: AccountDifference[];
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const current = reloading.status === 'ready';
  return (
    <Block
      title="Plata real"
      hint="Lo que de verdad hay en cada cuenta, contra lo que dice el libro. Una diferencia no impide cerrar."
      // On a phone the bar of the tabs of the count stays at the top: the step lands below it.
      className={cn(TAB_BLOCK, 'max-md:scroll-mt-36')}
      anchor="plata-real"
    >
      <NotLoaded reloading={reloading} what="la plata real" />
      {current && <p className="text-sm font-medium">{realMoneySummary(differences)}</p>}
      <div className="@container space-y-3">
        {differences.map((line) => (
          <AccountMoney
            key={line.accountId}
            reconciliationId={reconciliationId}
            line={line}
            canWrite={canWrite}
            current={current}
            onSaved={onSaved}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">El efectivo contado del conteo se compara solo con Efectivo.</p>
    </Block>
  );
}
