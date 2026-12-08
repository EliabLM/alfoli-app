'use client';

import Link from 'next/link';
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import type { CountedCash, CountLine, CountSheet } from '@/domain/count';
import { ANONYMOUS_TITHE } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { dayLabel } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../form-state';
import { AmountField, MemberPicker } from '../libro/entry-form';
import { RecordExpenseButton } from '../libro/record-entry';
import { TitheTotalsCard } from '../libro/tithe-totals';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { recordEnvelopeAction } from './actions';
import { CountedCashBlock, CountedCashLine } from './counted-cash';
import { LooseCash } from './loose-cash';

// The count (Conteo) of the meeting: envelopes, cash offerings, transfers and
// distribution, in one column on a phone. On a wide screen the counted cash
// stays at the side, as the Design (spec 128).

export function Block({ title, hint, children, anchor }: { title: string; hint: string; children: ReactNode; anchor?: string }) {
  const id = useId();
  return (
    <section id={anchor} aria-labelledby={id} className="space-y-3 border-t border-border pt-4 max-md:scroll-mt-14">
      <div>
        <h3 id={id} className="text-base font-semibold">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Total({ label, amount, testId }: { label: string; amount: bigint; testId: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
      <span className="text-sm font-medium">{label}</span>
      <span data-testid={testId} className="font-serif text-2xl font-bold tabular-nums">
        {formatPesos(amount)}
      </span>
    </p>
  );
}

/** Who an entry of the count is from, or its concept. */
const lineName = (line: CountLine) => line.memberName ?? (line.anonymous ? ANONYMOUS_TITHE : line.concept);

/** The entries of a block; with `editLabel`, each one can be corrected and comes back here. */
function Lines({ lines, editLabel }: { lines: CountLine[]; editLabel?: (line: CountLine) => string }) {
  if (lines.length === 0) return null;
  return (
    <ul className="divide-y divide-secondary">
      {lines.map((line) => (
        <li key={line.id} className="flex min-h-11 items-center gap-3 py-1.5">
          <span className="min-w-0 flex-1">
            <span className={cn('block text-[15px] break-words', line.anonymous && 'italic')}>{lineName(line)}</span>
            <span className="block text-[13px] text-muted-foreground">{dayLabel(line.date)}</span>
          </span>
          <span className="font-bold whitespace-nowrap tabular-nums">{formatPesos(line.amount)}</span>
          {editLabel && (
            <Button asChild variant="ghost" size="icon">
              <Link href={`/libro/${line.id}/editar?volver=conciliacion`} aria-label={editLabel(line)}>
                <Pencil aria-hidden="true" />
              </Link>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A key of the keyboard, in the help of the Design. */
function Key({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-border bg-muted px-1.5 py-px font-sans text-xs font-semibold">{children}</kbd>;
}

/**
 * One envelope after another: saving leaves the form empty, ready for the next
 * one. `hidden` takes the form away but keeps saying that the last one was
 * saved, so nobody records it twice.
 */
function EnvelopeForm({
  reconciliationId,
  members,
  hidden,
  onSaved,
}: {
  reconciliationId: string;
  members: Member[];
  hidden: boolean;
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState(recordEnvelopeAction, INITIAL_FORM_STATE);
  const [member, setMember] = useState<Member | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [amount, setAmount] = useState('');
  const [saved, setSaved] = useState(false);
  const amountInput = useRef<HTMLInputElement>(null);

  function pickMember(next: Member | null) {
    setMember(next);
    // At once, inside the touch or the key, so a phone opens its numeric keyboard.
    if (next) amountInput.current?.focus();
  }

  function markAnonymous(next: boolean) {
    setAnonymous(next);
    if (!next) return;
    setMember(null);
    amountInput.current?.focus();
  }

  useEffect(() => {
    if (!state.done) return;
    // Without a member or the mark the search comes back, and takes the cursor.
    setMember(null);
    setAnonymous(false);
    setAmount('');
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <div>
      <form action={action} noValidate aria-label="Sobre de diezmo" hidden={hidden} className="space-y-3">
        <input type="hidden" name="reconciliationId" value={reconciliationId} />
        <MemberPicker members={members} member={member} onPick={pickMember} anonymous={anonymous} onAnonymous={markAnonymous} />
        <AmountField value={amount} onChange={setAmount} inputRef={amountInput} />
        <p className="hidden flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-muted-foreground md:flex">
          <span className="flex gap-1">
            <Key>↑</Key>
            <Key>↓</Key>
          </span>
          elegir (la primera opción es Diezmo anónimo) <Key>Enter</Key> pasar al monto <Key>Enter</Key> en el monto guarda y vuelve al buscador
        </p>
        {state.error && (
          <Alert variant="destructive" role="alert">
            {state.error}
          </Alert>
        )}
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar sobre'}
        </Button>
      </form>
      {saved && state.done > 0 && (
        <SavedToast key={state.done} onDone={() => setSaved(false)}>
          Sobre guardado.
        </SavedToast>
      )}
    </div>
  );
}

/** What the meeting counts. A pastor sees the same figures, without the forms. */
export function CountSection({
  reconciliationId,
  count,
  titheTotals,
  countedCash,
  members,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  count: CountSheet;
  titheTotals: TitheTotals;
  countedCash: CountedCash;
  members: Member[];
  canWrite: boolean;
  /** Whether the figures could be loaded again after the last save. */
  reloading: Reloading;
  onSaved: () => void;
}) {
  const { envelopes, looseCash, transfers, expenses } = count;
  const { status } = reloading;
  const current = status === 'ready';
  const countedCashId = useId();
  return (
    // The line of the counted cash is fixed at the top of a phone: the search the cursor goes back to stays below it.
    <div className="space-y-5 max-md:[&_[role=combobox]]:scroll-mt-16">
      {!canWrite && <Alert variant="info">Usted ve el conteo en modo de solo lectura.</Alert>}
      {current && <CountedCashLine countedCash={countedCash} targetId={countedCashId} />}
      <div className="space-y-5 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-x-6 xl:gap-y-5 xl:space-y-0">
        <div className="min-w-0 space-y-5">
          <div className="space-y-4">
            <TitheTotalsCard totals={titheTotals} status={status} />
            <Block title="Sobres" hint="Los diezmos en efectivo, uno por uno, con su miembro o anónimos.">
              {canWrite && (
                <EnvelopeForm reconciliationId={reconciliationId} members={members} hidden={status !== 'ready'} onSaved={onSaved} />
              )}
              <NotLoaded reloading={reloading} what="los sobres" />
              {status === 'ready' && (
                <>
                  <Lines
                    lines={envelopes.lines}
                    editLabel={
                      canWrite ? (line) => (line.anonymous ? 'Corregir el sobre anónimo' : `Corregir el sobre de ${lineName(line)}`) : undefined
                    }
                  />
                  <Total label={envelopes.lines.length === 1 ? '1 sobre' : `${envelopes.lines.length} sobres`} amount={envelopes.total} testId="envelopes-total" />
                </>
              )}
            </Block>
          </div>

          <Block title="Ofrendas en efectivo" hint="La ofrenda sin sobre. Puede anotarla en varias partes; todas van al fondo de ofrendas.">
            <LooseCash reconciliationId={reconciliationId} lines={looseCash.lines} canWrite={canWrite} reloading={reloading} onSaved={onSaved} />
            {current && (
              <Total label={looseCash.lines.length === 1 ? '1 ofrenda' : `${looseCash.lines.length} ofrendas`} amount={looseCash.total} testId="loose-cash-total" />
            )}
          </Block>

          <Block title="Transferencias" hint="Los ingresos por transferencia que ya están en el libro: no se cuentan otra vez.">
            <NotLoaded reloading={reloading} what="las transferencias" />
            {current && (
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                <dt>Diezmos</dt>
                <dd className="text-right tabular-nums">{formatPesos(transfers.tithes)}</dd>
                <dt>Ofrendas</dt>
                <dd className="text-right tabular-nums">{formatPesos(transfers.offerings)}</dd>
                {transfers.others > 0n && (
                  <>
                    <dt>Otros fondos</dt>
                    <dd className="text-right tabular-nums">{formatPesos(transfers.others)}</dd>
                  </>
                )}
              </dl>
            )}
            {current && transfers.lines.length > 0 && (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary">
                  {transfers.lines.length === 1 ? 'Ver la transferencia' : `Ver las ${transfers.lines.length} transferencias`}
                </summary>
                <Lines lines={transfers.lines} />
              </details>
            )}
            {current && <Total label="Total" amount={transfers.total} testId="transfers-total" />}
          </Block>
        </div>

        <div className="min-w-0 xl:sticky xl:top-4 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <Block title="Efectivo contado" hint="El total de billetes que contó en la reunión. No es la plata real de los pastores." anchor={countedCashId}>
            <CountedCashBlock
              reconciliationId={reconciliationId}
              countedCash={countedCash}
              canWrite={canWrite}
              reloading={reloading}
              onSaved={onSaved}
            />
          </Block>
        </div>

        <div className="min-w-0">
          <Block title="Reparto y gastos" hint="Lo que se reparte en la reunión y los demás gastos pendientes.">
            <NotLoaded reloading={reloading} what="los gastos" />
            {current && <Lines lines={expenses.lines} editLabel={canWrite ? (line) => `Corregir el gasto «${line.concept}»` : undefined} />}
            {canWrite && <RecordExpenseButton />}
            {current && <Total label="Total" amount={expenses.total} testId="expenses-total" />}
          </Block>
        </div>
      </div>
    </div>
  );
}
