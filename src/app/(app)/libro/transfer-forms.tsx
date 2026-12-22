'use client';

import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatPesos, parsePesos } from '@/domain/money';
import { useNeedsConnection, useOfflineMode } from '../offline/offline-mode';
import { KeptUnsentNote, UnsentSaved, useRecordUnsent } from '../offline/record-unsent';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import { useSendOnce } from '../use-send-once';
import { AccountPicker, OutflowWarning, type AccountOption } from './account-picker';
import { recordAccountTransferAction } from './actions';
import { AmountField, asFund, type FundOption } from './entry-form';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AccountTransferForm({
  funds,
  accounts,
  today,
  initial,
  onSaved,
  onEarlier,
  footer,
}: {
  funds: FundOption[];
  accounts: AccountOption[];
  today: string;
  initial?: { from?: string; to?: string };
  onSaved: (message: ReactNode, warnings: string[]) => void;
  onEarlier?: () => void;
  footer?: ReactNode;
}) {
  const offline = useNeedsConnection();
  const catalogFunds = useMemo(() => funds.map(asFund), [funds]);
  const unsent = useRecordUnsent({ funds: catalogFunds, accounts });
  const keeping = useOfflineMode();
  const send = useSendOnce(recordAccountTransferAction, onEarlier, keeping ? unsent.ACCOUNT_TRANSFER : undefined);
  const [state, action, pending] = useFormAction(offline ? unsent.ACCOUNT_TRANSFER : send, { form: 'account-transfer' });
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const fundId = funds.find((fund) => fund.kind === 'GENERAL')?.id ?? '';
  const [fromAccountId, setFrom] = useState(initial?.from ?? '');
  const [toAccountId, setTo] = useState(initial?.to ?? '');
  const [missing, setMissing] = useState<{ from?: string; to?: string }>({});
  const sent = useRef('');

  useOnAccepted(state, () => {
    setConcept('');
    setAmount('');
    setFrom('');
    setTo('');
    onSaved(state.unsent ? <UnsentSaved /> : sent.current, state.warnings ?? []);
  });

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
      {offline && <KeptUnsentNote />}
      <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
        {footer}
        <Button type="submit" size="lg" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
          {pending ? 'Registrando…' : 'Registrar traslado entre cuentas'}
        </Button>
      </div>
    </form>
  );
}
