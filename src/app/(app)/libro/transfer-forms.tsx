'use client';

import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatPesos, parsePesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { AccountPicker, OutflowWarning, type AccountOption } from './account-picker';
import { recordAccountTransferAction } from './actions';
import { AmountField, type FundOption } from './entry-form';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * «Trasladar entre cuentas» of the Design (spec 155): money of the fund
 * General goes from one account to another, as passing it from the treasurer's
 * Nequi to the pastor's or depositing the cash. The money of a set-aside fund
 * is in no account (issue 173), so there is no fund to choose. The total does
 * not change. It is dated today. Before going to the server it asks for both accounts, and warns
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
  funds: FundOption[];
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
  const fundId = funds.find((fund) => fund.kind === 'GENERAL')?.id ?? '';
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
      <p className="text-sm text-muted-foreground">De su Nequi al del pastor, o consignar el efectivo. El total no cambia.</p>
      <input type="hidden" name="date" value={today} />
      <input type="hidden" name="fundId" value={fundId} />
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
