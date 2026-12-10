'use client';

import { useId } from 'react';
import type { MoneyAccount } from '@/domain/accounts';
import { formatPesos, parsePesos, type Cents } from '@/domain/money';
import { outflowWarning } from '@/domain/warnings';
import { Alert } from '@/components/ui/alert';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** An account of the church with what the book says it holds; null when the book did not load. */
export type AccountOption = MoneyAccount & { balance: Cents | null };

/** With more active accounts than this the buttons become a list (Design, decision 7). */
const MAX_BUTTONS = 6;

/** Efectivo, which a new entry proposes; the first account if there were none. */
export const proposedAccount = (accounts: readonly AccountOption[]): string =>
  (accounts.find((account) => account.kind === 'CASH' && account.active) ?? accounts.find((account) => account.active))?.id ?? '';

/**
 * The warning before money leaves an account that does not hold it (Design,
 * decision 8): amber, and it never blocks. Nothing while the amount is not a
 * valid one, the account is not chosen or its balance is not known.
 */
export function OutflowWarning({
  type,
  accounts,
  accountId,
  amount,
}: {
  type: 'EXPENSE' | 'CHANNEL_TRANSFER';
  accounts: readonly AccountOption[];
  accountId: string;
  amount: string;
}) {
  const account = accounts.find((candidate) => candidate.id === accountId);
  const parsed = parsePesos(amount);
  const message = account && account.balance !== null && parsed.ok ? outflowWarning(type, account.name, account.balance - parsed.cents) : null;
  if (!message) return null;
  return (
    <Alert variant="warning" role="status">
      {`${message} Puede registrarlo igual.`}
    </Alert>
  );
}

/**
 * Where the money of a movement is (spec 155): the active accounts as buttons in
 * two columns with their balance, or as a list when there are more than six.
 * The own account of an entry being corrected is offered even if it was
 * deactivated since, and says so. `disabledId` is the account of origin, which
 * cannot be the destination.
 *
 * The radios are not controlled: `defaultChecked` follows the choice, so the
 * form reset after a refusal keeps it (issue 147).
 */
export function AccountPicker({
  accounts,
  value,
  onChange,
  name,
  legend,
  label,
  own,
  disabledId,
  error,
}: {
  accounts: readonly AccountOption[];
  value: string;
  onChange: (id: string) => void;
  /** The field the form sends. */
  name: string;
  legend: string;
  /** The accessible name of the group: «Cuenta de origen» under «Sale de». */
  label: string;
  /** The account an entry already has. */
  own?: string;
  disabledId?: string;
  error?: string;
}) {
  const id = useId();
  const offered = accounts
    .filter((account) => account.active || account.id === own)
    .map((account) => ({ ...account, name: account.active ? account.name : `${account.name} (desactivada)` }));
  const errorId = `${id}-error`;
  const described = error ? { 'aria-invalid': true as const, 'aria-describedby': errorId } : {};
  const errorText = error && (
    <span id={errorId} role="alert" className="mt-1.5 block text-[13px] text-destructive">
      {error}
    </span>
  );

  if (offered.filter((account) => account.active).length > MAX_BUTTONS) {
    return (
      <div className="space-y-1.5">
        <label htmlFor={`${id}-list`} className="block text-sm font-medium">
          {legend}
        </label>
        <Select id={`${id}-list`} name={name} value={value} onChange={(event) => onChange(event.target.value)} aria-label={label === legend ? undefined : label} {...described}>
          <option value="">Elija la cuenta</option>
          {offered.map((account) => (
            <option key={account.id} value={account.id} disabled={account.id === disabledId}>
              {account.id === disabledId
                ? `${account.name} · Es la de origen`
                : account.balance === null
                  ? account.name
                  : `${account.name} · Saldo ${formatPesos(account.balance)}`}
            </option>
          ))}
        </Select>
        {errorText}
      </div>
    );
  }

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div role="radiogroup" aria-label={label} {...(error ? { 'aria-describedby': errorId } : {})} className="grid grid-cols-2 gap-2">
        {offered.map((account) => {
          const disabled = account.id === disabledId;
          const chosen = account.id === value && !disabled;
          // Without the book, the account goes without a balance.
          const note = disabled ? 'Es la de origen' : account.balance === null ? null : `Saldo ${formatPesos(account.balance)}`;
          return (
            <label
              key={account.id}
              className={cn(
                'relative flex min-h-14 min-w-0 flex-col justify-center gap-0.5 rounded-xl border px-3 py-2 text-left has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40',
                chosen ? 'border-[1.5px] border-primary bg-accent text-accent-foreground' : cn('bg-card', error ? 'border-destructive' : 'border-input'),
                disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer',
              )}
            >
              <input
                type="radio"
                name={name}
                value={account.id}
                disabled={disabled}
                defaultChecked={chosen}
                onChange={() => onChange(account.id)}
                className="sr-only"
              />
              <span className={cn('text-[15px] break-words', chosen ? 'font-semibold' : 'font-medium')}>{account.name}</span>
              {note && (
                <>
                  {' '}
                  <span className={cn('text-xs font-medium tabular-nums', !disabled && account.balance !== null && account.balance < 0n ? 'text-destructive' : 'opacity-80')}>
                    {note}
                  </span>
                </>
              )}
            </label>
          );
        })}
      </div>
      {errorText}
    </fieldset>
  );
}
