'use client';

import { useActionState, useEffect, useState } from 'react';
import { groupPesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { recordExpenseAction } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

type Option = { id: string; name: string };

/** The form to record an expense; the service checks everything and reports every problem at once. */
export function ExpenseForm({
  funds,
  ministries,
  lineItems,
  today,
}: {
  funds: Option[];
  ministries: Option[];
  lineItems: Option[];
  today: string;
}) {
  const [state, action, pending] = useActionState(recordExpenseAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected expense keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState('');
  const [ministryId, setMinistryId] = useState('');
  const [lineItemId, setLineItemId] = useState('');
  const [channel, setChannel] = useState('');
  const [relatedParty, setRelatedParty] = useState(false);
  // The warnings of a recorded expense stay until the treasurer starts the next one.
  const [dismissed, setDismissed] = useState(0);
  const touch = () => setDismissed(state.done);
  const warnings = state.done !== dismissed ? (state.warnings ?? []) : [];

  // After a recorded expense the form is ready for the next one, keeping the date.
  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFundId('');
    setMinistryId('');
    setLineItemId('');
    setChannel('');
    setRelatedParty(false);
  }, [state.done]);

  return (
    <form
      action={action}
      noValidate
      aria-labelledby="expense-form-title"
      className="mt-6 space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <h2 id="expense-form-title" className="font-semibold">
        Registrar un gasto
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Fecha
          <Input name="date" type="date" value={date} onChange={(event) => { touch(); setDate(event.target.value); }} className="mt-1" />
        </label>
        <label className="block text-sm font-medium">
          Monto
          <span className="relative mt-1 block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">$</span>
            <Input
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="120.000"
              value={amount}
              onChange={(event) => { touch(); setAmount(groupPesos(event.target.value)); }}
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
          placeholder="Ej.: pago de servicios públicos"
          value={concept}
          onChange={(event) => { touch(); setConcept(event.target.value); }}
          className="mt-1"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Fondo
          <Select name="fundId" value={fundId} onChange={(event) => { touch(); setFundId(event.target.value); }} className="mt-1">
            <option value="">Elige un fondo</option>
            {funds.map((fund) => (
              <option key={fund.id} value={fund.id}>
                {fund.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="block text-sm font-medium">
          Ministerio
          <Select name="ministryId" value={ministryId} onChange={(event) => { touch(); setMinistryId(event.target.value); }} className="mt-1">
            <option value="">Elige un ministerio</option>
            {ministries.map((ministry) => (
              <option key={ministry.id} value={ministry.id}>
                {ministry.name}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Rubro (opcional)
          <Select name="lineItemId" value={lineItemId} onChange={(event) => { touch(); setLineItemId(event.target.value); }} className="mt-1">
            <option value="">Sin rubro</option>
            {lineItems.map((lineItem) => (
              <option key={lineItem.id} value={lineItem.id}>
                {lineItem.name}
              </option>
            ))}
          </Select>
        </label>
        <fieldset className="text-sm">
          <legend className="font-medium">Medio</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2 py-2">
            <label className="flex min-h-6 items-center gap-2">
              <input
                type="radio"
                name="channel"
                value="CASH"
                checked={channel === 'CASH'}
                onChange={() => { touch(); setChannel('CASH'); }}
                className="size-4"
              />
              Efectivo
            </label>
            <label className="flex min-h-6 items-center gap-2">
              <input
                type="radio"
                name="channel"
                value="TRANSFER"
                checked={channel === 'TRANSFER'}
                onChange={() => { touch(); setChannel('TRANSFER'); }}
                className="size-4"
              />
              Transferencia
            </label>
          </div>
        </fieldset>
      </div>
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="relatedParty"
          checked={relatedParty}
          onChange={(event) => { touch(); setRelatedParty(event.target.checked); }}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <span>
          Pago a una persona vinculada a la tesorería
          <span className="block text-xs text-muted-foreground">Se lista aparte para que los pastores lo revisen.</span>
        </span>
      </label>
      {warnings.length > 0 && (
        <div role="status" className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
          <p className="font-medium">Gasto registrado, con avisos</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      {state.error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? 'Registrando…' : 'Registrar gasto'}
      </Button>
    </form>
  );
}
