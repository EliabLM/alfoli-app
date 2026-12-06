'use client';

import { useActionState, useEffect, useState } from 'react';
import { groupPesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { recordIncomeAction } from './actions';
import { INPUT, PRIMARY } from './form-styles';

/** The form to record an income; the service checks everything and reports every problem at once. */
export function IncomeForm({ funds, today }: { funds: { id: string; name: string }[]; today: string }) {
  const [state, action, pending] = useActionState(recordIncomeAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected income keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState('');
  const [channel, setChannel] = useState('');

  // After a recorded income the form is ready for the next one, keeping the date.
  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFundId('');
    setChannel('');
  }, [state.done]);

  return (
    <form
      action={action}
      noValidate
      aria-labelledby="income-form-title"
      className="mt-6 space-y-3 rounded-lg border border-stone-200 bg-white p-4"
    >
      <h2 id="income-form-title" className="font-semibold">
        Registrar un ingreso
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Fecha
          <input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className={`mt-1 ${INPUT}`} />
        </label>
        <label className="block text-sm font-medium">
          Monto
          <span className="relative mt-1 block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-stone-500">$</span>
            <input
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              placeholder="150.000"
              value={amount}
              onChange={(event) => setAmount(groupPesos(event.target.value))}
              className={`${INPUT} pl-7 text-right tabular-nums`}
            />
          </span>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Concepto
        <input
          name="concept"
          maxLength={200}
          autoComplete="off"
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
          className={`mt-1 ${INPUT}`}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Fondo
          <select name="fundId" value={fundId} onChange={(event) => setFundId(event.target.value)} className={`mt-1 ${INPUT}`}>
            <option value="">Elige un fondo</option>
            {funds.map((fund) => (
              <option key={fund.id} value={fund.id}>
                {fund.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="text-sm">
          <legend className="font-medium">Medio</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2 py-2">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="channel"
                value="CASH"
                checked={channel === 'CASH'}
                onChange={() => setChannel('CASH')}
                className="size-4"
              />
              Efectivo
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="channel"
                value="TRANSFER"
                checked={channel === 'TRANSFER'}
                onChange={() => setChannel('TRANSFER')}
                className="size-4"
              />
              Transferencia
            </label>
          </div>
        </fieldset>
      </div>
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? 'Registrando…' : 'Registrar ingreso'}
      </button>
    </form>
  );
}
