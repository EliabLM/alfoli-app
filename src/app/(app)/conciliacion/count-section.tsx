'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import type { CountedCash, CountLine, CountSheet } from '@/domain/count';
import type { FortnightSummary } from '@/domain/fortnight-summary';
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
import type { AccountOption } from '../libro/account-picker';
import { AmountField, MemberPicker } from '../libro/entry-form';
import { RecordExpenseButton, useSavedExpense } from '../libro/record-entry';
import { TitheTotalsCard } from '../libro/tithe-totals';
import { NotLoaded } from '../load-state';
import { orOffline, UNSURE_IF_SAVED } from '../or-offline';
import type { Reloading } from '../use-reloadable';
import { recordEnvelopeAction } from './actions';
import { Block } from './block';
import { COUNT_PARTS, PartTabs, TAB_BLOCK, usePartTabs } from './part-tabs';
import { STEP_EVENT } from './reconciliation-steps';
import { CountedCashBlock, CountedCashLine } from './counted-cash';
import { FortnightSummaryLines } from './fortnight-summary';
import { LooseCash } from './loose-cash';
import { TitheKeysHelp } from './tithe-keys-help';
import { Transfers } from './transfers';

const record = orOffline(recordEnvelopeAction, UNSURE_IF_SAVED);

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

const lineName = (line: CountLine) => line.memberName ?? (line.anonymous ? ANONYMOUS_TITHE : line.concept);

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
  const [state, action, pending] = useActionState(record, INITIAL_FORM_STATE);
  const [member, setMember] = useState<Member | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [amount, setAmount] = useState('');
  const [saved, setSaved] = useState(false);
  const amountInput = useRef<HTMLInputElement>(null);

  function pickMember(next: Member | null) {
    setMember(next);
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
    setMember(null);
    setAnonymous(false);
    setAmount('');
    setSaved(true);
    onSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <div>
      <form action={action} noValidate aria-label="Sobre de diezmo" hidden={hidden} className="space-y-3">
        <input type="hidden" name="reconciliationId" value={reconciliationId} />
        <MemberPicker members={members} member={member} onPick={pickMember} anonymous={anonymous} onAnonymous={markAnonymous} />
        <AmountField value={amount} onChange={setAmount} inputRef={amountInput} />
        <TitheKeysHelp />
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

export function CountSection({
  reconciliationId,
  count,
  titheTotals,
  countedCash,
  summary,
  accounts,
  realMoney,
  members,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  count: CountSheet;
  titheTotals: TitheTotals;
  countedCash: CountedCash;
  summary: FortnightSummary;
  accounts: AccountOption[];
  realMoney: ReactNode;
  members: Member[];
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const { envelopes, looseCash, transfers, expenses } = count;
  const { status } = reloading;
  const current = status === 'ready';
  const savedExpense = useSavedExpense();
  const tabs = usePartTabs(COUNT_PARTS);
  const { select } = tabs;
  useEffect(() => {
    const onStep = (event: Event) => {
      if ((event as CustomEvent<string>).detail === 'plata-real') select('money');
    };
    window.addEventListener(STEP_EVENT, onStep);
    return () => window.removeEventListener(STEP_EVENT, onStep);
  }, [select]);
  return (
    <div id="conteo" ref={tabs.start} className="scroll-mt-4 space-y-5 max-md:[&_input]:scroll-mt-32">
      {!canWrite && <Alert variant="info">Usted ve el conteo en modo de solo lectura.</Alert>}
      <PartTabs tabs={tabs} label="Partes del conteo">
        {current && <CountedCashLine countedCash={countedCash} onClick={() => tabs.select('counted')} />}
      </PartTabs>
      <div className="space-y-5 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-x-6 xl:gap-y-5 xl:space-y-0">
        <div className="min-w-0 space-y-5">
          <div {...tabs.panel('envelopes')}>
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
          </div>

          <div {...tabs.panel('offerings')}>
            <Block title="Ofrendas en efectivo" hint="La ofrenda sin sobre. Puede anotarla en varias partes; todas van al fondo General como ofrenda." className={TAB_BLOCK}>
              <LooseCash reconciliationId={reconciliationId} lines={looseCash.lines} canWrite={canWrite} reloading={reloading} onSaved={onSaved} />
              {current && (
                <Total label={looseCash.lines.length === 1 ? '1 ofrenda' : `${looseCash.lines.length} ofrendas`} amount={looseCash.total} testId="loose-cash-total" />
              )}
            </Block>
          </div>

          <div {...tabs.panel('transfers')}>
            <Block title="Transferencias" hint="Lo que llegó a las cuentas digitales. Cada una queda en la cuenta a la que llegó." className={TAB_BLOCK}>
              <Transfers
                reconciliationId={reconciliationId}
                transfers={transfers}
                accounts={accounts}
                members={members}
                canWrite={canWrite}
                reloading={reloading}
                onSaved={onSaved}
              />
            </Block>
          </div>

          <div {...tabs.panel('money')}>{realMoney}</div>
        </div>

        <div className="min-w-0 space-y-5 xl:sticky xl:top-4 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:-mx-1 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto xl:px-1">
          <div {...tabs.panel('counted')}>
            <Block title="Efectivo contado" hint="El total de billetes que contó en la reunión. No es la plata real de los pastores." className={TAB_BLOCK}>
              <CountedCashBlock
                reconciliationId={reconciliationId}
                countedCash={countedCash}
                canWrite={canWrite}
                reloading={reloading}
                onSaved={onSaved}
              />
            </Block>
          </div>
          <div {...tabs.panel('summary')}>
            <Block title="Resumen de la quincena" hint="Como en la hoja. Se actualiza con cada movimiento." className={TAB_BLOCK}>
              <FortnightSummaryLines summary={summary} reloading={reloading} />
            </Block>
          </div>
        </div>

        <div className="min-w-0">
          <Block title="Gastos sueltos" hint="Los gastos pendientes registrados aparte del reparto. Ya están descontados de lo que hay para repartir.">
            <NotLoaded reloading={reloading} what="los gastos" detail={savedExpense} />
            {current && <Lines lines={expenses.lines} editLabel={canWrite ? (line) => `Corregir el gasto «${line.concept}»` : undefined} />}
            {canWrite && current && <RecordExpenseButton />}
            {current && <Total label="Total" amount={expenses.total} testId="expenses-total" />}
          </Block>
        </div>
      </div>
    </div>
  );
}
