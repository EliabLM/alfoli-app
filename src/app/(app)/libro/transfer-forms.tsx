'use client';

import { useActionState, useEffect, useState } from 'react';
import { groupPesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { recordChannelTransferAction, recordFundTransferAction } from './actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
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

const CHANNEL_OPTIONS: Option[] = [
  { id: 'CASH', name: 'Efectivo' },
  { id: 'TRANSFER', name: 'Transferencia' },
];

/** The form to move money from one fund to another; the service checks everything and reports every problem at once. */
export function FundTransferForm({ funds, today, onSaved }: { funds: Option[]; today: string; onSaved: () => void }) {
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
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Medio donde está el dinero</legend>
        <Segmented>
          {/* `defaultChecked`: the form reset after a refusal goes back to the default, which follows the choice. */}
          {CHANNEL_OPTIONS.map((option) => (
            <label key={option.id} className={segmentedItemClassName(channel === option.id)}>
              <input
                type="radio"
                name="channel"
                value={option.id}
                defaultChecked={channel === option.id}
                onChange={() => setChannel(option.id)}
                className="sr-only"
              />
              {option.name}
            </label>
          ))}
        </Segmented>
      </fieldset>
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? 'Registrando…' : 'Registrar traslado entre fondos'}
      </Button>
    </form>
    </Card>
  );
}

/** The form to move money from one channel to the other inside one fund. */
export function ChannelTransferForm({ funds, today, onSaved }: { funds: Option[]; today: string; onSaved: () => void }) {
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
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <Card asChild>
    <form action={action} noValidate aria-labelledby="channel-transfer-title" className={FORM}>
      <div className="flex flex-col gap-1">
        <h2 id="channel-transfer-title" className="font-serif text-xl leading-[26px] font-semibold">
          Trasladar entre medios
        </h2>
        <p className="text-sm text-muted-foreground">Consignar el efectivo o sacar del Nequi: el dinero cambia de medio y el fondo sigue igual.</p>
      </div>
      <CommonFields
        date={date}
        setDate={setDate}
        amount={amount}
        setAmount={setAmount}
        concept={concept}
        setConcept={setConcept}
        placeholder="Ej.: consignación del efectivo al Nequi"
        idPrefix="channel-transfer"
      />
      <SelectField id="channel-fund" label="Fondo" name="fundId" value={fundId} onChange={setFundId} empty="Elija un fondo" options={funds} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField id="from-channel" label="Medio de origen" name="fromChannel" value={fromChannel} onChange={setFromChannel} empty="Elija el medio de origen" options={CHANNEL_OPTIONS} />
        <SelectField id="to-channel" label="Medio de destino" name="toChannel" value={toChannel} onChange={setToChannel} empty="Elija el medio de destino" options={CHANNEL_OPTIONS} />
      </div>
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? 'Registrando…' : 'Registrar traslado entre medios'}
      </Button>
    </form>
    </Card>
  );
}
