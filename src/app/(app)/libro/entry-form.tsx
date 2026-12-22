'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { X, Search, UserPlus } from 'lucide-react';
import type { Fund } from '@/domain/funds';
import {
  ANONYMOUS_TITHE,
  conceptForKind,
  formProblems,
  isIncomeClass,
  titheConcept,
  type ExpenseInput,
  type FormField,
  type IncomeClass,
} from '@/domain/ledger';
import { memberTypeWord, searchTitheMembers, type Member } from '@/domain/members';
import { groupPesos } from '@/domain/money';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { normalizeName } from '@/domain/user-name';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Segmented, chipClassName, segmentedItemClassName } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import type { FormState } from '../form-state';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import type { Reloading } from '../use-reloadable';
import { useMemberCatalog } from './member-catalog';
import { UnsentChip } from '../offline/unsent-chip';
import { NewMemberDialog } from './new-member-dialog';
import { LoadFailed } from '../load-state';
import { TitheTotalsCard } from './tithe-totals';
import { AccountPicker, OutflowWarning, type AccountOption } from './account-picker';

export type { AccountOption } from './account-picker';

export type EntryKind = 'INCOME' | 'EXPENSE';
export type FundOption = Pick<Fund, 'id' | 'name' | 'kind'>;
type Option = { id: string; name: string };
type Action = (state: FormState, form: FormData) => Promise<FormState>;

const MAX_RESULTS = 4;
const optionClassName = (marked: boolean, extra: string) =>
  cn(
    'flex min-h-11 w-full items-center border-t border-border px-3 py-2 text-left text-[15px]',
    marked ? 'bg-accent shadow-[inset_3px_0_0_var(--primary)]' : 'hover:bg-muted',
    extra,
  );
export const asFund = (fund: FundOption): Fund => ({ ...fund, active: true, restricted: false });

type FundChip = { key: string; label: string; fundId: string; incomeClass: IncomeClass | '' };

function fundChips(funds: readonly FundOption[], isIncome: boolean, own: string): FundChip[] {
  const chip = (fund: FundOption): FundChip => ({ key: fund.id, label: fund.name, fundId: fund.id, incomeClass: '' });
  const general = funds.find((fund) => fund.kind === 'GENERAL');
  const old = funds.filter((fund) => fund.id === own && fund !== general).map(chip);
  if (!general) return old;
  if (!isIncome) return [chip(general), ...old];
  return [
    { key: `${general.id}-TITHE`, label: 'Diezmo', fundId: general.id, incomeClass: 'TITHE' },
    { key: `${general.id}-OFFERING`, label: 'Ofrenda', fundId: general.id, incomeClass: 'OFFERING' },
    ...old,
  ];
}

function useRefusalInView(state: FormState, alert: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (state.error && window.matchMedia?.('(max-width: 767px)').matches) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [state, alert]);
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <span id={id} className="block text-[13px] font-normal text-destructive">
      {message}
    </span>
  );
}

export function AmountField({
  value,
  onChange,
  error,
  label = 'Monto',
  allowZero = false,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  label?: string;
  allowZero?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={`${id}-amount`} className="block text-sm font-medium">
        {label}
      </label>
      <div
        className={cn(
          'flex h-16 items-center gap-1.5 rounded-xl border bg-card px-4 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/25',
          error ? 'border-destructive' : 'border-input',
        )}
      >
        <span aria-hidden="true" className="font-serif text-[28px] text-muted-foreground">
          $
        </span>
        <input
          ref={inputRef}
          id={`${id}-amount`}
          name="amount"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(event) => onChange(groupPesos(event.target.value, { allowZero }))}
          {...(error ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-amount-error` } : {})}
          className="min-w-0 flex-1 bg-transparent font-serif text-[32px] font-bold tabular-nums outline-none placeholder:text-muted-foreground"
        />
      </div>
      <FieldError id={`${id}-amount-error`} message={error} />
    </div>
  );
}

export function MemberPicker({
  members,
  member,
  onPick,
  anonymous,
  onAnonymous,
  error,
  kind = 'TITHE',
}: {
  members: Member[];
  member: Member | null;
  onPick: (member: Member | null) => void;
  anonymous: boolean;
  onAnonymous: (anonymous: boolean) => void;
  error?: string;
  kind?: 'TITHE' | 'OFFERING';
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(true);
  const [moved, setMoved] = useState<number | null>(null);
  const [catalog, addToCatalog] = useMemberCatalog(members);
  const { found, deactivated } = useMemo(() => searchTitheMembers(catalog, query), [catalog, query]);
  const shown = open ? found.slice(0, MAX_RESULTS) : [];
  const newName = normalizeName(query);
  const offersNew = open && newName !== '' && found.length === 0 && deactivated.length === 0;
  const withAnonymous = kind === 'TITHE';
  const lead = withAnonymous ? 1 : 0;
  const options = open ? lead + shown.length + (offersNew ? 1 : 0) : 0;
  const first = !query.trim() ? (withAnonymous ? 0 : -1) : options > lead ? lead : -1;
  const active = Math.min(moved ?? first, options - 1);
  const createIndex = shown.length + lead;
  const [creating, setCreating] = useState<string | null>(null);
  const [created, setCreated] = useState(0);
  const optionId = (index: number) => `${id}-option-${index}`;

  const search = useRef<HTMLInputElement>(null);
  const answered = member !== null || anonymous;
  const chosen = useRef(answered);
  useEffect(() => {
    if (chosen.current && !answered) {
      search.current?.focus();
      setCreated(0);
    }
    chosen.current = answered;
  }, [answered]);

  function type(text: string) {
    setQuery(text);
    setMoved(null);
    setOpen(true);
  }

  function pick(candidate: Member) {
    type('');
    onPick(candidate);
  }

  function mark(next: boolean) {
    type('');
    onAnonymous(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const { key } = event;
    if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(key) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (key === 'Escape') {
      setOpen(false);
      setMoved(null);
    } else if (key === 'Enter') {
      if (withAnonymous && active === 0) mark(true);
      else if (shown[active - lead]) pick(shown[active - lead]);
      else if (offersNew && active === createIndex) setCreating(query);
    } else if (!open) {
      setOpen(true);
    } else if (options > 0) {
      const step = key === 'ArrowDown' ? 1 : -1;
      const from = active < 0 && step < 0 ? 1 : active;
      setMoved((from + step + options) % options);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <label htmlFor={`${id}-member`} className="block text-sm font-medium">
          {withAnonymous ? 'Miembro que diezma' : '¿De quién? (opcional)'}
        </label>
        {withAnonymous && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px] font-medium">
            <input
              ref={(box) => {
                if (box) box.defaultChecked = anonymous;
              }}
              type="checkbox"
              checked={anonymous}
              onChange={(event) => mark(event.target.checked)}
              className="size-5 accent-primary"
            />
            Anónimo
          </label>
        )}
      </div>
      <input type="hidden" name="memberId" value={member?.id ?? ''} />
      {anonymous && <input type="hidden" name="anonymous" value="on" />}
      {anonymous ? (
        <div className="flex min-h-12 flex-wrap items-center gap-x-2.5 rounded-lg border border-dashed border-input bg-muted px-3 py-2 text-[15px]">
          <b>{ANONYMOUS_TITHE}</b>
          <span className="text-[13px] text-muted-foreground">Sin miembro. Cuenta en los diezmos y en el diezmo de diezmos.</span>
        </div>
      ) : member ? (
        <div className="flex h-12 items-center gap-2 rounded-lg border border-primary bg-accent pr-1.5 pl-3">
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-primary">{member.name}</span>
          {member.unsent && <UnsentChip>Sin enviar</UnsentChip>}
          <button
            type="button"
            aria-label="Cambiar miembro"
            onClick={() => onPick(null)}
            className="flex size-10 items-center justify-center rounded-lg text-primary hover:bg-primary/10"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
        </div>
      ) : (
        <div
          className={cn(
            'overflow-hidden rounded-lg border bg-card focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25',
            error ? 'border-destructive' : 'border-input',
          )}
        >
          <div className="flex h-11 items-center gap-2 px-3">
            <Search aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
            <input
              ref={search}
              id={`${id}-member`}
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={options > 0}
              aria-controls={`${id}-matches`}
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              placeholder="Escriba el nombre o el apellido"
              value={query}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-member-error` : undefined}
              onChange={(event) => type(event.target.value)}
              onKeyDown={onKeyDown}
              onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: 'nearest' })}
              className="block h-full w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div id={`${id}-matches`} role="listbox" aria-label="Coincidencias">
            {open && withAnonymous && (
              <button
                id={optionId(0)}
                type="button"
                role="option"
                aria-selected={active === 0}
                tabIndex={-1}
                onClick={() => mark(true)}
                className={optionClassName(active === 0, 'gap-1')}
              >
                <span className="font-semibold">{ANONYMOUS_TITHE}</span>
                <span className="shrink-0 text-muted-foreground">· sin miembro</span>
              </button>
            )}
            {shown.map((candidate, index) => (
              <button
                key={candidate.id}
                id={optionId(index + lead)}
                type="button"
                role="option"
                aria-selected={index + lead === active}
                tabIndex={-1}
                onClick={() => pick(candidate)}
                className={optionClassName(index + lead === active, 'gap-1')}
              >
                <span className="min-w-0 break-words">{candidate.name}</span>
                <span className="shrink-0 text-muted-foreground">· {memberTypeWord(candidate.type)}</span>
                {candidate.unsent && <UnsentChip>Sin enviar</UnsentChip>}
              </button>
            ))}
            {offersNew && (
              <button
                id={optionId(createIndex)}
                type="button"
                role="option"
                aria-selected={active === createIndex}
                tabIndex={-1}
                onClick={() => setCreating(query)}
                className={optionClassName(active === createIndex, 'gap-2 font-semibold')}
              >
                <UserPlus aria-hidden="true" className="size-[18px] shrink-0 text-primary" />
                <span className="min-w-0 break-words">Crear «{newName}»</span>
              </button>
            )}
          </div>
          {open &&
            deactivated.map((candidate) => (
              <p key={candidate.id} className="border-t border-border px-3 py-2.5 text-sm text-muted-foreground">
                «{candidate.name}» está desactivado. Se activa en{' '}
                <Link href="/miembros" className="font-medium text-primary underline">
                  Miembros
                </Link>
                .
              </p>
            ))}
        </div>
      )}
      <FieldError id={`${id}-member-error`} message={error} />
      {creating !== null && (
        <NewMemberDialog
          typed={creating}
          members={catalog}
          onCreated={addToCatalog}
          onChosen={(chosenMember, isNew) => {
            pick(chosenMember);
            if (isNew) setCreated((count) => count + 1);
          }}
          onClose={() => setCreating(null)}
          returnFocus={search}
        />
      )}
      {created > 0 && (
        <SavedToast key={created} onDone={() => setCreated(0)}>
          Miembro creado y elegido.
        </SavedToast>
      )}
    </div>
  );
}

export function EntryForm({
  type,
  onTypeChange,
  initial,
  incomeDate,
  titheTotals,
  reloading,
  hidden,
  funds,
  accounts,
  ministries,
  lineItems,
  members,
  actions,
  label,
  layout,
  footer,
  onDone,
}: {
  type: EntryKind;
  onTypeChange?: (type: EntryKind) => void;
  initial: ExpenseInput;
  incomeDate?: string;
  titheTotals?: TitheTotals;
  reloading?: Reloading;
  hidden?: Record<string, string>;
  funds: FundOption[];
  accounts: AccountOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  actions: Record<EntryKind, Action>;
  label: string;
  layout: 'sheet' | 'page';
  footer: (pending: boolean) => ReactNode;
  onDone: (state: FormState, another: boolean) => void;
}) {
  const id = useId();
  const [incomeState, incomeAction, incomePending] = useFormAction(actions.INCOME, { form: layout === 'page' ? 'entry-edit' : 'income' });
  const [expenseState, expenseAction, expensePending] = useFormAction(actions.EXPENSE, { form: layout === 'page' ? 'entry-edit' : 'expense' });
  const [state, action, pending] =
    type === 'INCOME' ? [incomeState, incomeAction, incomePending] : [expenseState, expenseAction, expensePending];
  const refusal = useRef<HTMLDivElement>(null);
  useRefusalInView(incomeState, refusal);
  useRefusalInView(expenseState, refusal);

  const [typedDate, setDate] = useState<string | null>(null);
  const proposed = type === 'INCOME' ? incomeDate : undefined;
  const date = typedDate ?? proposed ?? initial.date;
  const [concept, setConcept] = useState(initial.concept);
  const [amount, setAmount] = useState(initial.amount);
  const [pickedFund, setFundId] = useState(initial.fundId);
  const [incomeClass, setIncomeClass] = useState(initial.incomeClass ?? '');
  const [accountId, setAccountId] = useState(initial.accountId);
  const ownMember = members.find((candidate) => candidate.id === initial.memberId) ?? null;
  const [member, setMember] = useState<Member | null>(ownMember);
  const [anonymous, setAnonymous] = useState(initial.anonymous ?? false);
  const [ministryId, setMinistryId] = useState(initial.ministryId);
  const [lineItemId, setLineItemId] = useState(initial.lineItemId);
  const [relatedParty, setRelatedParty] = useState(initial.relatedParty);
  const [tried, setTried] = useState(false);
  const amountInput = useRef<HTMLInputElement>(null);

  const allFunds = useMemo(() => funds.map(asFund), [funds]);
  const isIncome = type === 'INCOME';
  const chips = fundChips(funds, isIncome, initial.fundId);
  const fundId = !isIncome && chips.length === 1 ? chips[0].fundId : pickedFund;
  const fund = allFunds.find((candidate) => candidate.id === fundId) ?? null;
  const kind = isIncome && fund?.kind === 'GENERAL' && isIncomeClass(incomeClass) ? incomeClass : 'OTHER';
  const values: ExpenseInput = {
    date,
    concept,
    amount,
    fundId,
    incomeClass,
    accountId,
    memberId: member?.id ?? '',
    anonymous,
    ministryId,
    lineItemId,
    relatedParty,
  };
  const problems: Partial<Record<FormField, string>> = tried ? formProblems(type, values, allFunds) : {};
  const hasProblems = Object.keys(problems).length > 0;
  const errorId = (field: FormField) => `${id}-${field}-error`;
  const invalid = (field: FormField) =>
    problems[field] ? { 'aria-invalid': true as const, 'aria-describedby': errorId(field) } : {};


  function pickMember(next: Member | null) {
    setMember(next);
    if (next) amountInput.current?.focus();
  }

  function markAnonymous(next: boolean) {
    setAnonymous(next);
    setConcept(titheConcept(concept, next));
    if (!next) return;
    setMember(null);
    amountInput.current?.focus();
  }

  function pickFund(next: FundChip) {
    if (isIncome) setConcept(conceptForKind(concept, fund && kind, next.incomeClass || 'OTHER'));
    setFundId(next.fundId);
    setIncomeClass(next.incomeClass);
    const same = next.fundId === initial.fundId && next.incomeClass === (initial.incomeClass ?? '');
    const carriesMember = isIncomeClass(next.incomeClass) && isIncomeClass(incomeClass);
    setMember(same ? ownMember : carriesMember ? member : null);
    setAnonymous(same && (initial.anonymous ?? false));
  }

  function switchType(next: EntryKind) {
    if (next === type || !onTypeChange) return;
    setConcept('');
    setFundId('');
    setIncomeClass('');
    setMember(null);
    setAnonymous(false);
    setMinistryId('');
    setLineItemId('');
    setRelatedParty(false);
    setTried(false);
    onTypeChange(next);
  }

  useOnAccepted(state, () => {
    const another = layout === 'sheet' && kind === 'TITHE' && fund !== null;
    if (another) {
      setMember(null);
      setAnonymous(false);
      setAmount('');
      setConcept(conceptForKind('', null, kind));
      setTried(false);
    }
    onDone(state, another);
  });

  function check(event: FormEvent<HTMLFormElement>) {
    if (Object.keys(formProblems(type, values, allFunds)).length === 0) return;
    event.preventDefault();
    setTried(true);
  }

  return (
    <form
      action={action}
      onSubmit={check}
      noValidate
      aria-label={label}
      className={cn(layout === 'sheet' && 'flex min-h-0 flex-1 flex-col')}
    >
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className={cn('space-y-[18px]', layout === 'sheet' ? 'flex-1 overflow-y-auto p-4 md:px-6 md:py-5' : '')}>
        {onTypeChange && (
          <Segmented role="tablist" aria-label="Tipo de movimiento" className="md:hidden">
            {(['INCOME', 'EXPENSE'] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={type === option}
                onClick={() => switchType(option)}
                className={segmentedItemClassName(type === option)}
              >
                {option === 'INCOME' ? 'Ingreso' : 'Gasto'}
              </button>
            ))}
          </Segmented>
        )}

        <AmountField value={amount} onChange={setAmount} error={problems.amount} inputRef={amountInput} />

        <input type="hidden" name="fundId" value={fundId} />
        <input type="hidden" name="incomeClass" value={incomeClass} />
        {(isIncome || chips.length > 1) && (
          <fieldset aria-describedby={problems.fund ? errorId('fund') : undefined}>
            <legend className="mb-2 text-sm font-medium">Fondo</legend>
            <div key={type} className="flex flex-wrap gap-2">
              {chips.map((option) => {
                const chosen = fundId === option.fundId && incomeClass === option.incomeClass;
                return (
                  <label key={option.key} className={chipClassName(chosen, Boolean(problems.fund))}>
                    <input
                      type="radio"
                      name="fundChoice"
                      value={option.key}
                      defaultChecked={chosen}
                      onChange={() => pickFund(option)}
                      className="sr-only"
                    />
                    {option.label}
                  </label>
                );
              })}
            </div>
            <span className="mt-1.5 block">
              <FieldError id={errorId('fund')} message={problems.fund} />
            </span>
          </fieldset>
        )}

        {kind === 'TITHE' && titheTotals && (
          <div>
            <TitheTotalsCard totals={titheTotals} status={reloading?.status} />
            {reloading?.status === 'failed' && (
              <LoadFailed title="No pudimos cargar los totales de diezmos" onRetry={reloading.retry} className="py-4" />
            )}
          </div>
        )}

        {(kind === 'TITHE' || kind === 'OFFERING') && (
          <MemberPicker
            kind={kind}
            members={members}
            member={member}
            onPick={pickMember}
            anonymous={anonymous}
            onAnonymous={markAnonymous}
            error={problems.member}
          />
        )}

        {!isIncome && (
          <div className="grid gap-[18px] sm:grid-cols-2 sm:gap-3">
            <div className="space-y-1.5">
              <label htmlFor={`${id}-ministry`} className="block text-sm font-medium">
                Ministerio
              </label>
              <Select
                id={`${id}-ministry`}
                name="ministryId"
                value={ministryId}
                onChange={(event) => setMinistryId(event.target.value)}
                {...invalid('ministry')}
              >
                <option value="">Elija el ministerio</option>
                {ministries.map((ministry) => (
                  <option key={ministry.id} value={ministry.id}>
                    {ministry.name}
                  </option>
                ))}
              </Select>
              <FieldError id={errorId('ministry')} message={problems.ministry} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${id}-line-item`} className="block text-sm font-medium">
                Rubro <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <Select id={`${id}-line-item`} name="lineItemId" value={lineItemId} onChange={(event) => setLineItemId(event.target.value)}>
                <option value="">Sin rubro</option>
                {lineItems.map((lineItem) => (
                  <option key={lineItem.id} value={lineItem.id}>
                    {lineItem.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}

        <AccountPicker
          accounts={accounts}
          value={accountId}
          onChange={setAccountId}
          name="accountId"
          legend="Cuenta"
          label="Cuenta"
          own={initial.accountId}
          error={problems.account}
        />
        {!isIncome && <OutflowWarning type="EXPENSE" accounts={accounts} accountId={accountId} amount={amount} />}

        <div className="grid gap-[18px] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:gap-3">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-concept`} className="block text-sm font-medium">
              Concepto
            </label>
            <Input
              id={`${id}-concept`}
              name="concept"
              autoComplete="off"
              placeholder={isIncome ? 'Ej.: venta de empanadas' : 'Ej.: pago de servicios públicos'}
              value={concept}
              onChange={(event) => setConcept(event.target.value)}
              {...invalid('concept')}
            />
            <FieldError id={errorId('concept')} message={problems.concept} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${id}-date`} className="block text-sm font-medium">
              Fecha
            </label>
            <Input id={`${id}-date`} name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
        </div>
        <p className="-mt-3 text-[13px] text-muted-foreground">
          {proposed
            ? 'Fecha propuesta: la quincena que cerrará la próxima reunión. Puede cambiarla.'
            : 'La fecha real. Si es de una quincena ya conciliada, entra en la próxima conciliación.'}
        </p>

        {!isIncome && (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-[1.4]">
            <input
              type="checkbox"
              name="relatedParty"
              defaultChecked={relatedParty}
              onChange={(event) => setRelatedParty(event.target.checked)}
              className="mt-0.5 size-[22px] shrink-0 accent-primary"
            />
            <span>
              Pago a una persona vinculada a la tesorería
              <span className="block text-[13px] text-muted-foreground">Se lista aparte para que los pastores lo revisen.</span>
            </span>
          </label>
        )}

        {hasProblems ? (
          <Alert variant="destructive" role="alert">
            Revise los campos marcados en rojo.
          </Alert>
        ) : (
          state.error && (
            <Alert ref={refusal} variant="destructive" role="alert" className="scroll-mb-4">
              {state.error}
            </Alert>
          )
        )}
      </div>
      <div className={cn(layout === 'sheet' ? 'border-t border-border px-4 pt-3 pb-5 md:px-6 md:py-4' : 'mt-6')}>{footer(pending)}</div>
    </form>
  );
}
