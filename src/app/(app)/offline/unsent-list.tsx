'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, CloudOff, Loader2, Pencil, Trash2 } from 'lucide-react';
import { distributionText, partAmount } from '@/domain/distribution';
import type { ExpenseInput } from '@/domain/ledger';
import { MEMBER_TYPE_LABELS, type Member, type MemberType } from '@/domain/members';
import { formatPesos, parsePesos } from '@/domain/money';
import { clockLabel } from '@/domain/time';
import type { MeetingPart } from '@/domain/unsent-meeting';
import { heldBy, unsentMembers } from '@/domain/unsent-member';
import type { UnsentAccountTransfer, UnsentExpense, UnsentIncome, UnsentInput, UnsentOutflow } from '@/domain/unsent';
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
import { UnsentChip } from './unsent-chip';
import { useUnsent, useUnsentReady } from './unsent';
import type { StoredUnsent } from './unsent-store';

export type UnsentCatalogs = {
  funds: FundOption[];
  accounts: AccountOption[];
  members: Member[];
  ministries?: { id: string; name: string }[];
  lineItems?: { id: string; name: string }[];
};

const CLASS_LABEL = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' } as const;

const RECONCILIATION_HREF = '/conciliacion';

function whenLabel(item: StoredUnsent) {
  return `registrado a las ${clockLabel(item.deviceAt)}`;
}

function pesos(amount: string) {
  const parsed = parsePesos(amount);
  return parsed.ok ? formatPesos(parsed.cents) : `$${amount}`;
}

function meetingSummary(input: MeetingPart, accountName: (id: string) => string | undefined, when: string) {
  const line = (who: string, amount: string, what?: string) => ({
    who,
    amount,
    tone: 'neutral' as const,
    detail: ['Conciliación', what, when].filter(Boolean).join(' · '),
  });
  if (input.part === 'OPEN') return line('Abrir la conciliación', '', input.title);
  if (input.part === 'TITLE') return line('Título de la conciliación', '', input.title);
  if (input.part === 'ATTENDEES') return line('Presentes', '', input.attendeeIds.length === 1 ? '1 presente' : `${input.attendeeIds.length} presentes`);
  if (input.part === 'COUNTED_CASH') return line('Efectivo contado', pesos(input.amount));
  if (input.part === 'DISTRIBUTION') {
    const lines = input.lines.map((one) => ({ ...one, parts: one.parts.map((typed) => ({ accountId: typed.accountId, amount: partAmount(typed.amount) })) }));
    return line('Reparto', '', distributionText(lines));
  }
  return line(`Plata real · ${accountName(input.accountId) ?? 'Cuenta'}`, pesos(input.amount));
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
  if (item.kind === 'MEETING') return meetingSummary(item.input, accountName, whenLabel(item));
  if (item.kind === 'MEMBER') {
    const type = MEMBER_TYPE_LABELS[item.input.type as MemberType];
    return { who: item.input.name, amount: '', tone: 'neutral' as const, detail: ['Miembro nuevo', type].filter(Boolean).join(' · ') };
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
  title = '¿Descartar el registro?',
  confirm = 'Descartar',
  description = 'No llegó al libro. Si lo descarta, no se podrá recuperar.',
  onClose,
  onDiscard,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  title?: string;
  confirm?: string;
  description?: ReactNode;
  onClose: () => void;
  onDiscard: (item: StoredUnsent) => void;
}) {
  const summary = item && unsentSummary(item, catalogs);
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="top-auto rounded-t-2xl md:top-0 md:rounded-none">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-5 md:px-6">
          {summary && (
            <p className="rounded-xl bg-secondary px-3.5 py-3 text-[15px]">
              <b>{summary.who}</b> · {summary.detail.split(' · ')[0]} · {summary.amount}
            </p>
          )}
          <SheetDescription className="not-sr-only text-[15px]">{description}</SheetDescription>
          <div className="flex flex-col gap-2.5">
            <Button variant="destructive" size="lg" onClick={() => item && onDiscard(item)}>
              {confirm}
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
  description,
  onClose,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  title?: string;
  submit?: string;
  description?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <SheetDescription className="px-4 pt-1 md:px-6">
          {description ?? (
            <>
              Se guarda en este <ThisDevice /> y se envía solo si hay red.
            </>
          )}
        </SheetDescription>
        {item?.kind === 'ACCOUNT_TRANSFER' && <TransferCorrection key={item.submissionId} item={item} catalogs={catalogs} submit={submit} onClose={onClose} />}
        {item?.kind === 'OUTFLOW' && <OutflowCorrection key={item.submissionId} item={item} catalogs={catalogs} submit={submit} onClose={onClose} />}
        {(item?.kind === 'INCOME' || item?.kind === 'EXPENSE') && <EntryCorrection item={item} catalogs={catalogs} title={title} submit={submit} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

type Place = 'sent' | 'sending' | 'waiting';

function Row({ item, catalogs, number, children }: { item: StoredUnsent; catalogs: UnsentCatalogs; number?: number; children?: React.ReactNode }) {
  const { who, amount, detail, tone } = unsentSummary(item, catalogs);
  return (
    <li className="flex gap-3 border-t border-border px-4 py-3.5 first:border-t-0">
      {number !== undefined && (
        <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full border border-border text-[13px] font-semibold">
          {number}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <b className="text-[15px] break-words">{who}</b>
          <span className={cn('font-semibold tabular-nums', tone === 'income' && 'text-income')}>{amount}</span>
        </div>
        <p className="text-[13px] text-muted-foreground">{detail}</p>
        {children}
      </div>
    </li>
  );
}

function HeldNote({ item, items }: { item: StoredUnsent; items: readonly StoredUnsent[] }) {
  const holder = heldBy(item, items);
  if (holder?.kind !== 'MEMBER') return null;
  return <p className="text-[13px] text-warning">{`En espera del miembro «${holder.input.name}».`}</p>;
}

const STATUS_CLASS = 'inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold';

function SendingStatus({ place, refused }: { place: Place; refused: boolean }) {
  if (refused) return <span className={cn(STATUS_CLASS, 'bg-destructive-soft text-destructive')}>No se envió</span>;
  if (place === 'sent') {
    return (
      <span className={cn(STATUS_CLASS, 'bg-accent text-income')}>
        <Check aria-hidden="true" className="size-3" />
        Enviado
      </span>
    );
  }
  if (place === 'sending') {
    return (
      <span className={cn(STATUS_CLASS, 'bg-info-soft text-info')}>
        <Loader2 aria-hidden="true" className="size-3 animate-spin motion-reduce:animate-none" />
        Enviando…
      </span>
    );
  }
  return <span className={cn(STATUS_CLASS, 'bg-secondary text-muted-foreground')}>En espera</span>;
}

function EmptyList() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-accent text-income">
        <Check aria-hidden="true" className="size-6" />
      </span>
      <h2 className="font-sans text-[16px] font-semibold">Nada sin enviar</h2>
      <p className="text-sm text-muted-foreground">
        Todo lo hecho en este <ThisDevice /> ya llegó al libro.
      </p>
    </div>
  );
}

export function UnsentList(given: UnsentCatalogs) {
  const { items, sending, discard } = useUnsent();
  const waitingMembers = useMemo(() => unsentMembers(items), [items]);
  const catalogs = useMemo(() => ({ ...given, members: [...given.members, ...waitingMembers.filter(({ id }) => !given.members.some((member) => member.id === id))] }), [given, waitingMembers]);
  const ready = useUnsentReady();
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const batch = sending?.batch ?? [];
  const inBatch = new Set(batch.map(({ submissionId }) => submissionId));
  const refused = items.filter((item) => item.errors && !inBatch.has(item.submissionId));
  const kept = items.filter((item) => !item.errors);
  const find = (id: string | null) => items.find((item) => item.submissionId === id) ?? null;
  const placeOf = (index: number): Place => (!sending ? 'waiting' : index < sending.done ? 'sent' : index === sending.done ? 'sending' : 'waiting');
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Sin enviar</h1>
        <p className="text-sm text-muted-foreground">
          Lo hecho sin conexión en este <ThisDevice />. Se envía solo al volver la red, en este orden.
        </p>
      </header>

      {ready && items.length === 0 && !sending && <EmptyList />}

      {refused.length > 0 && (
        <section aria-label="No se pudo enviar" className="overflow-hidden rounded-xl border border-destructive bg-card">
          <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-sans text-[15px] font-semibold text-destructive">
            <CircleAlert aria-hidden="true" className="size-[18px]" />
            {`No se pudo enviar (${refused.length})`}
          </h2>
          <ul>
            {refused.map((item) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs}>
                <div className="rounded-lg bg-destructive-soft px-3 py-2.5 text-[14px] leading-5 text-destructive">
                  {item.errors?.map((error) => <p key={error}>{error}</p>)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {item.kind === 'MEETING' ? (
                    <Button asChild>
                      <Link href={RECONCILIATION_HREF}>Ir a la Conciliación</Link>
                    </Button>
                  ) : item.kind === 'MEMBER' ? null : (
                    <Button onClick={() => setCorrecting(item.submissionId)}>
                      <Pencil aria-hidden="true" />
                      Corregir y reenviar
                    </Button>
                  )}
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

      {sending && (
        <section aria-label="Enviando en orden" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="px-4 pt-3 font-sans text-[15px] font-semibold">Enviando en orden</h2>
          <p className="border-b border-border px-4 pb-3 text-[13px] text-muted-foreground">Del más viejo al más nuevo.</p>
          <ul>
            {batch.map((item, index) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs} number={index + 1}>
                <SendingStatus place={placeOf(index)} refused={Boolean(find(item.submissionId)?.errors)} />
              </Row>
            ))}
          </ul>
        </section>
      )}

      {!sending && kept.length > 0 && (
        <section aria-label="Por enviar" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="px-4 pt-3 font-sans text-[15px] font-semibold">{`Por enviar (${kept.length})`}</h2>
          <p className="border-b border-border px-4 pb-3 text-[13px] text-muted-foreground">Del más viejo al más nuevo.</p>
          <ul>
            {kept.map((item, index) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs} number={index + 1}>
                <UnsentChip className="w-fit">
                  <CloudOff aria-hidden="true" className="size-3" />
                  Sin enviar
                </UnsentChip>
                <HeldNote item={item} items={items} />
                <div className="flex flex-wrap items-center gap-2">
                  {item.kind !== 'MEMBER' && (
                    <Button variant="outline" onClick={() => setCorrecting(item.submissionId)}>
                      <Pencil aria-hidden="true" />
                      Corregir
                    </Button>
                  )}
                  <Button variant="ghost" className="text-destructive hover:bg-destructive-soft" onClick={() => setDiscarding(item.submissionId)}>
                    <Trash2 aria-hidden="true" />
                    Borrar
                  </Button>
                </div>
              </Row>
            ))}
          </ul>
        </section>
      )}

      <CorrectUnsentSheet
        item={find(correcting)}
        catalogs={catalogs}
        {...(find(correcting)?.errors
          ? {}
          : {
              title: 'Corregir el registro',
              submit: 'Guardar cambios',
              description: (
                <>
                  Todavía no se ha enviado: el cambio se guarda en este <ThisDevice /> y se envía con lo demás.
                </>
              ),
            })}
        onClose={() => setCorrecting(null)}
      />
      <DiscardUnsentSheet
        item={find(discarding)}
        catalogs={catalogs}
        {...(find(discarding)?.errors
          ? {}
          : {
              title: '¿Borrar este registro?',
              confirm: 'Borrar',
              description: (
                <>
                  Todavía no llegó al libro: se borra de este <ThisDevice /> y no se envía.
                </>
              ),
            })}
        onClose={() => setDiscarding(null)}
        onDiscard={async (item) => {
          await discard(item.submissionId);
          setDiscarding(null);
        }}
      />
    </main>
  );
}
