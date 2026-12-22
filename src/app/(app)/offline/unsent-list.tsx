'use client';

import { useMemo, useState } from 'react';
import { CircleAlert, Pencil, Trash2 } from 'lucide-react';
import type { ExpenseInput } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { formatPesos, parsePesos } from '@/domain/money';
import { clockLabel } from '@/domain/time';
import { unsentCounts, type UnsentAccountTransfer, type UnsentExpense, type UnsentIncome, type UnsentInput, type UnsentOutflow } from '@/domain/unsent';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { FormState } from '../form-state';
import type { AccountOption } from '../libro/account-picker';
import { cn } from '@/lib/utils';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AccountPicker } from '../libro/account-picker';
import { AmountField, asFund, EntryForm, type FundOption } from '../libro/entry-form';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import { expenseInput, incomeInput, outflowInput, ThisDevice, transferInput } from './record-unsent';
import { useUnsent } from './unsent';
import type { StoredUnsent } from './unsent-store';

export type UnsentCatalogs = {
  funds: FundOption[];
  accounts: AccountOption[];
  members: Member[];
  ministries?: { id: string; name: string }[];
  lineItems?: { id: string; name: string }[];
};

const CLASS_LABEL = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' } as const;

function whenLabel(item: StoredUnsent) {
  return `registrado a las ${clockLabel(item.deviceAt)}`;
}

function pesos(amount: string) {
  const parsed = parsePesos(amount);
  return parsed.ok ? formatPesos(parsed.cents) : `$${amount}`;
}

export function unsentSummary(item: StoredUnsent, { funds, accounts, members, lineItems = [] }: UnsentCatalogs) {
  const accountName = (id: string) => accounts.find((account) => account.id === id)?.name;
  if (item.kind === 'EXPENSE') {
    const { input } = item;
    return {
      who: input.concept || lineItems.find((lineItem) => lineItem.id === input.lineItemId)?.name || 'Gasto',
      amount: `−${pesos(input.amount)}`,
      tone: 'expense' as const,
      detail: ['Gasto', lineItems.find((lineItem) => lineItem.id === input.lineItemId)?.name, accountName(input.accountId), whenLabel(item)].filter(Boolean).join(' · '),
    };
  }
  if (item.kind === 'ACCOUNT_TRANSFER') {
    const { input } = item;
    return {
      who: `${accountName(input.fromAccountId) ?? 'Cuenta'} → ${accountName(input.toAccountId) ?? 'Cuenta'}`,
      amount: pesos(input.amount),
      tone: 'neutral' as const,
      detail: ['Traslado entre cuentas', whenLabel(item)].join(' · '),
    };
  }
  if (item.kind === 'OUTFLOW') {
    const { input } = item;
    return {
      who: input.concept || 'Salida',
      amount: `−${pesos(input.amount)}`,
      tone: 'expense' as const,
      detail: ['Salida', funds.find((fund) => fund.id === input.fundId)?.name, whenLabel(item)].filter(Boolean).join(' · '),
    };
  }
  const { input } = item;
  const member = members.find((candidate) => candidate.id === input.memberId);
  const kind = CLASS_LABEL[input.incomeClass as keyof typeof CLASS_LABEL] ?? 'Ingreso';
  return {
    who: member?.name ?? (input.anonymous ? 'Diezmo anónimo' : input.concept || kind),
    amount: `+${pesos(input.amount)}`,
    tone: 'income' as const,
    detail: [kind, accountName(input.accountId), whenLabel(item)].filter(Boolean).join(' · '),
  };
}

export function DiscardUnsentSheet({
  item,
  catalogs,
  onClose,
  onDiscard,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  onClose: () => void;
  onDiscard: (item: StoredUnsent) => void;
}) {
  const summary = item && unsentSummary(item, catalogs);
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="top-auto rounded-t-2xl md:top-0 md:rounded-none">
        <SheetHeader>
          <SheetTitle>¿Descartar el registro?</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-5 md:px-6">
          {summary && (
            <p className="rounded-xl bg-secondary px-3.5 py-3 text-[15px]">
              <b>{summary.who}</b> · {summary.detail.split(' · ')[0]} · {summary.amount}
            </p>
          )}
          <SheetDescription className="not-sr-only text-[15px]">No llegó al libro. Si lo descarta, no se podrá recuperar.</SheetDescription>
          <div className="flex flex-col gap-2.5">
            <Button variant="destructive" size="lg" onClick={() => item && onDiscard(item)}>
              Descartar
            </Button>
            <Button variant="outline" size="lg" onClick={onClose}>
              Cancelar
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

type Correct = ReturnType<typeof useUnsent>['correct'];

function CorrectionFooter({ pending, submit, onClose }: { pending: boolean; submit: string; onClose: () => void }) {
  return (
    <div className="flex justify-end gap-2.5">
      <Button variant="outline" type="button" onClick={onClose} className="hidden md:inline-flex">
        Cancelar
      </Button>
      <Button size="lg" type="submit" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
        {pending ? 'Guardando…' : submit}
      </Button>
    </div>
  );
}

function useCorrection(correct: Correct, submissionId: string, catalogs: Parameters<Correct>[1], build: (form: FormData) => UnsentInput) {
  return useFormAction(
    async (_state: FormState, form: FormData): Promise<FormState> => {
      const answer = await correct(submissionId, catalogs, build(form));
      return answer.ok ? { error: null, done: Date.now() } : { error: answer.errors.join(' '), done: 0 };
    },
    { form: 'income' },
  );
}

function TransferCorrection({
  item,
  catalogs,
  submit,
  onClose,
}: {
  item: UnsentAccountTransfer;
  catalogs: UnsentCatalogs;
  submit: string;
  onClose: () => void;
}) {
  const { correct } = useUnsent();
  const { funds, accounts } = catalogs;
  const known = useMemo(() => ({ funds: funds.map(asFund), accounts, members: catalogs.members }), [funds, accounts, catalogs.members]);
  const [state, action, pending] = useCorrection(correct, item.submissionId, known, transferInput);
  useOnAccepted(state, onClose);
  const [amount, setAmount] = useState(item.input.amount);
  const [from, setFrom] = useState(item.input.fromAccountId);
  const [to, setTo] = useState(item.input.toAccountId);
  return (
    <form action={action} noValidate aria-label="Corregir traslado" className="flex flex-col gap-[18px] px-4 pb-5 md:px-6">
      <input type="hidden" name="date" value={item.input.date} />
      <input type="hidden" name="fundId" value={item.input.fundId} />
      <AmountField value={amount} onChange={setAmount} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="unsent-transfer-concept">Concepto (opcional)</Label>
        <Input id="unsent-transfer-concept" name="concept" autoComplete="off" defaultValue={item.input.concept} />
      </div>
      <AccountPicker accounts={accounts} value={from} onChange={setFrom} name="fromAccountId" legend="Sale de" label="Cuenta de origen" />
      <AccountPicker accounts={accounts} value={to} onChange={setTo} name="toAccountId" legend="Llega a" label="Cuenta de destino" disabledId={from} />
      <FormError error={state.error} />
      <CorrectionFooter pending={pending} submit={submit} onClose={onClose} />
    </form>
  );
}

function OutflowCorrection({
  item,
  catalogs,
  submit,
  onClose,
}: {
  item: UnsentOutflow;
  catalogs: UnsentCatalogs;
  submit: string;
  onClose: () => void;
}) {
  const { correct } = useUnsent();
  const funds = useMemo(() => catalogs.funds.map(asFund), [catalogs.funds]);
  const [state, action, pending] = useCorrection(correct, item.submissionId, { funds, accounts: catalogs.accounts, members: catalogs.members }, outflowInput);
  useOnAccepted(state, onClose);
  const [amount, setAmount] = useState(item.input.amount);
  return (
    <form action={action} noValidate aria-label="Corregir salida" className="flex flex-col gap-[18px] px-4 pb-5 md:px-6">
      <input type="hidden" name="fundId" value={item.input.fundId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="unsent-outflow-date">Fecha</Label>
        <Input id="unsent-outflow-date" name="date" type="date" defaultValue={item.input.date} />
      </div>
      <AmountField value={amount} onChange={setAmount} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="unsent-outflow-concept">Concepto</Label>
        <Input id="unsent-outflow-concept" name="concept" autoComplete="off" defaultValue={item.input.concept} />
      </div>
      <FormError error={state.error} />
      <CorrectionFooter pending={pending} submit={submit} onClose={onClose} />
    </form>
  );
}

function EntryCorrection({
  item,
  catalogs,
  title,
  submit,
  onClose,
}: {
  item: UnsentIncome | UnsentExpense;
  catalogs: UnsentCatalogs;
  title: string;
  submit: string;
  onClose: () => void;
}) {
  const { correct } = useUnsent();
  const { funds, accounts, members, ministries = [], lineItems = [] } = catalogs;
  const known = useMemo(
    () => ({
      funds: funds.map(asFund),
      accounts,
      members,
      ministries: ministries.map((entry) => ({ ...entry, active: true, protected: false })),
      lineItems: lineItems.map((entry) => ({ ...entry, active: true, protected: false })),
    }),
    [funds, accounts, members, ministries, lineItems],
  );
  const { submissionId } = item;
  const actions = useMemo(() => {
    const through =
      (build: (form: FormData) => UnsentInput) =>
      async (_state: FormState, form: FormData): Promise<FormState> => {
        const answer = await correct(submissionId, known, build(form));
        return answer.ok ? { error: null, done: Date.now() } : { error: answer.errors.join(' '), done: 0 };
      };
    return { INCOME: through(incomeInput), EXPENSE: through(expenseInput) };
  }, [submissionId, correct, known]);
  const initial: ExpenseInput =
    item.kind === 'EXPENSE' ? item.input : { ...item.input, ministryId: '', lineItemId: '', relatedParty: false };
  return (
    <EntryForm
      key={submissionId}
      type={item.kind}
      initial={initial}
      funds={funds}
      accounts={accounts}
      ministries={ministries}
      lineItems={lineItems}
      members={members}
      actions={actions}
      label={title}
      layout="sheet"
      onDone={onClose}
      footer={(pending) => <CorrectionFooter pending={pending} submit={submit} onClose={onClose} />}
    />
  );
}

export function CorrectUnsentSheet({
  item,
  catalogs,
  title = 'Corregir y reenviar',
  submit = 'Reenviar',
  onClose,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  title?: string;
  submit?: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <SheetDescription className="px-4 pt-1 md:px-6">Se guarda en este <ThisDevice /> y se envía solo si hay red.</SheetDescription>
        {item?.kind === 'ACCOUNT_TRANSFER' && <TransferCorrection key={item.submissionId} item={item} catalogs={catalogs} submit={submit} onClose={onClose} />}
        {item?.kind === 'OUTFLOW' && <OutflowCorrection key={item.submissionId} item={item} catalogs={catalogs} submit={submit} onClose={onClose} />}
        {(item?.kind === 'INCOME' || item?.kind === 'EXPENSE') && <EntryCorrection item={item} catalogs={catalogs} title={title} submit={submit} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function Row({ item, catalogs, children }: { item: StoredUnsent; catalogs: UnsentCatalogs; children?: React.ReactNode }) {
  const { who, amount, detail, tone } = unsentSummary(item, catalogs);
  return (
    <li className="flex flex-col gap-2.5 border-t border-border px-4 py-3.5 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <b className="text-[15px] break-words">{who}</b>
        <span className={cn('font-semibold tabular-nums', tone === 'income' && 'text-income')}>{amount}</span>
      </div>
      <p className="text-[13px] text-muted-foreground">{detail}</p>
      {children}
    </li>
  );
}

export function UnsentList(catalogs: UnsentCatalogs) {
  const { items, discard } = useUnsent();
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const { rejected, waiting } = unsentCounts(items);
  const refused = items.filter((item) => item.errors);
  const kept = items.filter((item) => !item.errors);
  const find = (id: string | null) => items.find((item) => item.submissionId === id) ?? null;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Sin enviar</h1>
        <p className="text-sm text-muted-foreground">
          Lo hecho sin conexión en este <ThisDevice />. Se envía solo al volver la red, en este orden.
        </p>
      </header>

      {items.length === 0 && <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-muted-foreground">Nada sin enviar.</p>}

      {rejected > 0 && (
        <section aria-label="No se pudo enviar" className="overflow-hidden rounded-xl border border-destructive bg-card">
          <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-sans text-[15px] font-semibold text-destructive">
            <CircleAlert aria-hidden="true" className="size-[18px]" />
            {`No se pudo enviar (${rejected})`}
          </h2>
          <ul>
            {refused.map((item) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs}>
                <div className="rounded-lg bg-destructive-soft px-3 py-2.5 text-[14px] leading-5 text-destructive">
                  {item.errors?.map((error) => <p key={error}>{error}</p>)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => setCorrecting(item.submissionId)}>
                    <Pencil aria-hidden="true" />
                    Corregir y reenviar
                  </Button>
                  <Button variant="ghost" className="text-destructive hover:bg-destructive-soft" onClick={() => setDiscarding(item.submissionId)}>
                    <Trash2 aria-hidden="true" />
                    Descartar
                  </Button>
                </div>
              </Row>
            ))}
          </ul>
        </section>
      )}

      {waiting > 0 && (
        <section aria-label="Esperando envío" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="border-b border-border px-4 py-3 font-sans text-[15px] font-semibold">{`Esperando envío (${waiting})`}</h2>
          <ul>
            {kept.map((item) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs} />
            ))}
          </ul>
        </section>
      )}

      <CorrectUnsentSheet item={find(correcting)} catalogs={catalogs} onClose={() => setCorrecting(null)} />
      <DiscardUnsentSheet
        item={find(discarding)}
        catalogs={catalogs}
        onClose={() => setDiscarding(null)}
        onDiscard={async (item) => {
          await discard(item.submissionId);
          setDiscarding(null);
        }}
      />
    </main>
  );
}
