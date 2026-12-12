'use client';

import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatPesos, parsePesos } from '@/domain/money';
import { INITIAL_FORM_STATE } from '../form-state';
import { orOffline, UNSURE_IF_SAVED } from '../or-offline';
import { AccountPicker, OutflowWarning, type AccountOption } from './account-picker';
import { recordAccountTransferAction } from './actions';
import { AmountField, type FundOption } from './entry-form';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const record = orOffline(recordAccountTransferAction, UNSURE_IF_SAVED);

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
  initial?: { from?: string; to?: string };
  onSaved: (message: string, warnings: string[]) => void;
  footer?: ReactNode;
}) {
  const [state, action, pending] = useActionState(record, INITIAL_FORM_STATE);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const fundId = funds.find((fund) => fund.kind === 'GENERAL')?.id ?? '';
  const [fromAccountId, setFrom] = useState(initial?.from ?? '');
  const [toAccountId, setTo] = useState(initial?.to ?? '');
  const [missing, setMissing] = useState<{ from?: string; to?: string }>({});
  const sent = useRef('');

  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFrom('');
    setTo('');
    onSaved(sent.current, state.warnings ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  const name = (id: string) => accounts.find((account) => account.id === id)?.name ?? '';

  function pickFrom(id: string) {
    setFrom(id);
    setMissing((current) => ({ ...current, from: undefined }));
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
