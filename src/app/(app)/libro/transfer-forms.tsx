'use client';

import { useActionState, useEffect, useState } from 'react';
import { groupPesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { recordChannelTransferAction, recordFundTransferAction } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

type Option = { id: string; name: string };

const FORM = 'mt-6 space-y-3 rounded-lg border border-border bg-card p-4';

/** The date, the amount and the concept every transfer has. */
function CommonFields({
  date,
  setDate,
  amount,
  setAmount,
  concept,
  setConcept,
  placeholder,
}: {
  date: string;
  setDate: (value: string) => void;
  amount: string;
  setAmount: (value: string) => void;
  concept: string;
  setConcept: (value: string) => void;
  placeholder: string;
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Fecha
          <Input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1" />
        </label>
        <label className="block text-sm font-medium">
          Monto
          <span className="relative mt-1 block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
            <Input
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="150.000"
              value={amount}
              onChange={(event) => setAmount(groupPesos(event.target.value))}
              className="pl-7 text-right tabular-nums"
            />
          </span>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Concepto
        <Input
          name="concept"
          maxLength={200}
          autoComplete="off"
          placeholder={placeholder}
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
          className="mt-1"
        />
      </label>
    </>
  );
}

function SelectField({
  label,
  name,
  value,
  onChange,
  empty,
  options,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  empty: string;
  options: Option[];
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <Select name={name} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1">
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </Select>
    </label>
  );
}

const CHANNEL_OPTIONS: Option[] = [
  { id: 'CASH', name: 'Efectivo' },
  { id: 'TRANSFER', name: 'Transferencia' },
];

/** The form to move money from one fund to another; the service checks everything and reports every problem at once. */
export function FundTransferForm({ funds, today }: { funds: Option[]; today: string }) {
  const [state, action, pending] = useActionState(recordFundTransferAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected transfer keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fromFundId, setFromFundId] = useState('');
  const [toFundId, setToFundId] = useState('');
  const [channel, setChannel] = useState('');

  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFromFundId('');
    setToFundId('');
    setChannel('');
  }, [state.done]);

  return (
    <form action={action} noValidate aria-labelledby="fund-transfer-title" className={FORM}>
      <h2 id="fund-transfer-title" className="font-semibold">
        Trasladar entre fondos
      </h2>
      <p className="text-sm text-muted-foreground">Pasa plata de un fondo a otro sin crear un ingreso ni un gasto. El total no cambia.</p>
      <CommonFields
        date={date}
        setDate={setDate}
        amount={amount}
        setAmount={setAmount}
        concept={concept}
        setConcept={setConcept}
        placeholder="Ej.: traslado a protemplo por decisión de los pastores"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Fondo de origen" name="fromFundId" value={fromFundId} onChange={setFromFundId} empty="Elige el fondo de origen" options={funds} />
        <SelectField label="Fondo de destino" name="toFundId" value={toFundId} onChange={setToFundId} empty="Elige el fondo de destino" options={funds} />
      </div>
      <fieldset className="text-sm">
        <legend className="font-medium">Medio donde está la plata</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2 py-2">
          {CHANNEL_OPTIONS.map((option) => (
            <label key={option.id} className="flex min-h-6 items-center gap-2">
              <input
                type="radio"
                name="channel"
                value={option.id}
                checked={channel === option.id}
                onChange={() => setChannel(option.id)}
                className="size-4"
              />
              {option.name}
            </label>
          ))}
        </div>
      </fieldset>
      {state.error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? 'Registrando…' : 'Registrar traslado entre fondos'}
      </Button>
    </form>
  );
}

/** The form to move money from one channel to the other inside one fund. */
export function ChannelTransferForm({ funds, today }: { funds: Option[]; today: string }) {
  const [state, action, pending] = useActionState(recordChannelTransferAction, INITIAL_FORM_STATE);
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState('');
  const [fromChannel, setFromChannel] = useState('');
  const [toChannel, setToChannel] = useState('');

  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFundId('');
    setFromChannel('');
    setToChannel('');
  }, [state.done]);

  return (
    <form action={action} noValidate aria-labelledby="channel-transfer-title" className={FORM}>
      <h2 id="channel-transfer-title" className="font-semibold">
        Trasladar entre medios
      </h2>
      <p className="text-sm text-muted-foreground">Consignar el efectivo o sacar del Nequi: la plata cambia de medio y el fondo sigue igual.</p>
      <CommonFields
        date={date}
        setDate={setDate}
        amount={amount}
        setAmount={setAmount}
        concept={concept}
        setConcept={setConcept}
        placeholder="Ej.: consignación del efectivo al Nequi"
      />
      <SelectField label="Fondo" name="fundId" value={fundId} onChange={setFundId} empty="Elige un fondo" options={funds} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Medio de origen" name="fromChannel" value={fromChannel} onChange={setFromChannel} empty="Elige el medio de origen" options={CHANNEL_OPTIONS} />
        <SelectField label="Medio de destino" name="toChannel" value={toChannel} onChange={setToChannel} empty="Elige el medio de destino" options={CHANNEL_OPTIONS} />
      </div>
      {state.error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? 'Registrando…' : 'Registrar traslado entre medios'}
      </Button>
    </form>
  );
}
