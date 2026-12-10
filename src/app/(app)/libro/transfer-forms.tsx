'use client';

import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatPesos, groupPesos, parsePesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { AccountPicker, OutflowWarning, proposedAccount, type AccountOption } from './account-picker';
import { recordAccountTransferAction, recordFundTransferAction } from './actions';
import { AmountField } from './entry-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

type Option = { id: string; name: string };

const FORM = 'mt-6 flex flex-col gap-4 p-4';

/** The date, the amount and the concept every transfer has. */
function CommonFields({
  date,
  setDate,
  amount,
  setAmount,
  concept,
  setConcept,
  placeholder,
  idPrefix,
}: {
  date: string;
  setDate: (value: string) => void;
  amount: string;
  setAmount: (value: string) => void;
  concept: string;
  setConcept: (value: string) => void;
  placeholder: string;
  idPrefix: string;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-date`}>Fecha</Label>
          <Input id={`${idPrefix}-date`} name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-amount`}>Monto</Label>
          <span className="relative block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
            <Input
              id={`${idPrefix}-amount`}
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="150.000"
              value={amount}
              onChange={(event) => setAmount(groupPesos(event.target.value))}
              className="pl-7 text-right tabular-nums"
            />
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-concept`}>Concepto</Label>
        <Input
          id={`${idPrefix}-concept`}
          name="concept"
          autoComplete="off"
          placeholder={placeholder}
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
        />
      </div>
    </>
  );
}

function SelectField({
  id,
  label,
  name,
  value,
  onChange,
  empty,
  options,
}: {
  id: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  empty: string;
  options: Option[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={name} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** The form to move money from one fund to another; the service checks everything and reports every problem at once. */
export function FundTransferForm({
  funds,
  accounts,
  today,
  onSaved,
}: {
  funds: Option[];
  accounts: AccountOption[];
  today: string;
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState(recordFundTransferAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected transfer keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fromFundId, setFromFundId] = useState('');
  const [toFundId, setToFundId] = useState('');
  // The money stays in one account: Efectivo is proposed, as for a new entry.
  const [accountId, setAccountId] = useState(() => proposedAccount(accounts));

  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFromFundId('');
    setToFundId('');
    setAccountId(proposedAccount(accounts));
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <Card asChild>
    <form action={action} noValidate aria-labelledby="fund-transfer-title" className={FORM}>
      <div className="flex flex-col gap-1">
        <h2 id="fund-transfer-title" className="font-serif text-xl leading-[26px] font-semibold">
          Trasladar entre fondos
        </h2>
        <p className="text-sm text-muted-foreground">Pase dinero de un fondo a otro sin crear un ingreso ni un gasto. El total no cambia.</p>
      </div>
      <CommonFields
        date={date}
        setDate={setDate}
        amount={amount}
        setAmount={setAmount}
        concept={concept}
        setConcept={setConcept}
        placeholder="Ej.: traslado a protemplo por decisión de los pastores"
        idPrefix="fund-transfer"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField id="from-fund" label="Fondo de origen" name="fromFundId" value={fromFundId} onChange={setFromFundId} empty="Elija el fondo de origen" options={funds} />
        <SelectField id="to-fund" label="Fondo de destino" name="toFundId" value={toFundId} onChange={setToFundId} empty="Elija el fondo de destino" options={funds} />
      </div>
      <AccountPicker
        accounts={accounts}
        value={accountId}
        onChange={setAccountId}
        name="accountId"
        legend="Cuenta donde está el dinero"
        label="Cuenta donde está el dinero"
      />
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? 'Registrando…' : 'Registrar traslado entre fondos'}
      </Button>
    </form>
    </Card>
  );
}

/**
 * «Trasladar entre cuentas» of the Design (spec 155): money of one fund goes
 * from one account to another, as passing it from the treasurer's Nequi to the
 * pastor's or depositing the cash. The fund and the total do not change. It is
 * dated today. Before going to the server it asks for both accounts, and warns
 * when the account of origin would be left below zero, which never blocks.
 */
export function AccountTransferForm({
  funds,
  accounts,
  today,
  initial,
  onSaved,
  footer,
}: {
  funds: Option[];
  accounts: AccountOption[];
  today: string;
  /** The accounts it starts with, when it is opened from the catalog of accounts. */
  initial?: { from?: string; to?: string };
  /** What was moved, in the words of the Design, and the warnings of the server. */
  onSaved: (message: string, warnings: string[]) => void;
  /** Besides the button that saves: the panel adds Cancelar. */
  footer?: ReactNode;
}) {
  const [state, action, pending] = useActionState(recordAccountTransferAction, INITIAL_FORM_STATE);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState('');
  const [fromAccountId, setFrom] = useState(initial?.from ?? '');
  const [toAccountId, setTo] = useState(initial?.to ?? '');
  // Marked only after a Save without them, never before.
  const [missing, setMissing] = useState<{ from?: string; to?: string }>({});
  // What was sent, for the message once it is saved.
  const sent = useRef('');

  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFundId('');
    setFrom('');
    setTo('');
    onSaved(sent.current, state.warnings ?? []);
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  const name = (id: string) => accounts.find((account) => account.id === id)?.name ?? '';

  function pickFrom(id: string) {
    setFrom(id);
    setMissing((current) => ({ ...current, from: undefined }));
    // The account of origin cannot be the destination.
    if (id === toAccountId) setTo('');
  }

  function pickTo(id: string) {
    setTo(id);
    setMissing((current) => ({ ...current, to: undefined }));
  }

  function check(event: FormEvent<HTMLFormElement>) {
    const next = {
      from: fromAccountId ? undefined : 'Elija la cuenta de origen.',
      to: toAccountId ? undefined : 'Elija la cuenta de destino.',
    };
    if (next.from || next.to) {
      event.preventDefault();
      setMissing(next);
      return;
    }
    const parsed = parsePesos(amount);
    sent.current = `Traslado registrado: ${parsed.ok ? formatPesos(parsed.cents) : `$${amount}`} de ${name(fromAccountId)} a ${name(toAccountId)}.`;
  }

  return (
    <form action={action} onSubmit={check} noValidate aria-label="Trasladar entre cuentas" className="flex flex-col gap-[18px]">
      <p className="text-sm text-muted-foreground">De su Nequi al del pastor, o consignar el efectivo. El fondo y el total no cambian.</p>
      <input type="hidden" name="date" value={today} />
      <AmountField value={amount} onChange={setAmount} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-transfer-concept">Concepto (opcional)</Label>
        <Input
          id="account-transfer-concept"
          name="concept"
          autoComplete="off"
          placeholder="Ej.: paso del Nequi del tesorero al del pastor"
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
        />
      </div>
      <SelectField id="account-transfer-fund" label="Fondo" name="fundId" value={fundId} onChange={setFundId} empty="Elija el fondo" options={funds} />
      <AccountPicker
        accounts={accounts}
        value={fromAccountId}
        onChange={pickFrom}
        name="fromAccountId"
        legend="Sale de"
        label="Cuenta de origen"
        error={missing.from}
      />
      <AccountPicker
        accounts={accounts}
        value={toAccountId}
        onChange={pickTo}
        name="toAccountId"
        legend="Llega a"
        label="Cuenta de destino"
        disabledId={fromAccountId}
        error={missing.to}
      />
      <OutflowWarning type="ACCOUNT_TRANSFER" accounts={accounts} accountId={fromAccountId} amount={amount} />
      <FormError error={state.error} />
      <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
        {footer}
        <Button type="submit" size="lg" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
          {pending ? 'Registrando…' : 'Registrar traslado entre cuentas'}
        </Button>
      </div>
    </form>
  );
}
