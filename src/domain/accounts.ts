/**
 * The accounts (Cuentas) of a church (spec 155): where the money is, each with
 * its own balance. Every church has the account Efectivo, kept by the pastors
 * and told by its kind; the others (a Nequi, a bank account) are digital.
 * Pure: no database or framework. The balances are added up in ./ledger.ts.
 */

import type { Rejection } from './funds';
import type { Channel } from './ledger';
import type { Cents } from './money';

export type MoneyAccountKind = 'CASH' | 'REGULAR';

export type MoneyAccount = { id: string; name: string; kind: MoneyAccountKind; active: boolean };

/**
 * The channel an entry in this account still carries while the channel lives
 * in the database (it goes with issue 161): cash for Efectivo, a transfer for
 * any other. Only the tithe totals still read it.
 */
export function channelOf(account: Pick<MoneyAccount, 'kind'>): Channel {
  return account.kind === 'CASH' ? 'CASH' : 'TRANSFER';
}

/** Efectivo, the account a new income or expense proposes. */
export function cashAccount<T extends Pick<MoneyAccount, 'kind'>>(accounts: readonly T[]): T | null {
  return accounts.find((account) => account.kind === 'CASH') ?? null;
}

/**
 * The two accounts the books had before there were more (spec 155): Efectivo
 * and the first digital one, «Nequi del tesorero», even if deactivated since.
 * A closed reconciliation always shows them, so the old minutes stay as they were.
 */
export function originalAccounts<T extends Pick<MoneyAccount, 'kind'>>(accounts: readonly T[]): T[] {
  const digital = accounts.find((account) => account.kind !== 'CASH');
  const cash = cashAccount(accounts);
  return [cash, digital].filter((account): account is T => Boolean(account));
}

/** Where a transfer of the count goes: the first active account that is not Efectivo («Nequi del tesorero»). */
export function firstDigitalAccount<T extends Pick<MoneyAccount, 'kind' | 'active'>>(accounts: readonly T[]): T | null {
  return accounts.find((account) => account.kind !== 'CASH' && account.active) ?? null;
}

// ---------------------------------------------------------------------------
// The catalog of accounts (issue 160): the treasurer creates, renames,
// deactivates and reactivates them. None is deleted.
// ---------------------------------------------------------------------------

export type NewAccountResult = { ok: true; account: Pick<MoneyAccount, 'name' | 'kind' | 'active'> } | Rejection;
/** A change to one account: the service saves `after` and logs both. */
export type AccountChangeResult = { ok: true; before: MoneyAccount; after: MoneyAccount } | Rejection;

export const MAX_ACCOUNT_NAME_LENGTH = 60;

export function planNewAccount(_accounts: readonly MoneyAccount[], _input: { name: string }): NewAccountResult {
  throw new Error('Not implemented');
}

export function planAccountRename(_accounts: readonly MoneyAccount[], _id: string, _newName: string): AccountChangeResult {
  throw new Error('Not implemented');
}

/** `balance` is what the book says the account holds. */
export function planAccountActive(_accounts: readonly MoneyAccount[], _id: string, _active: boolean, _balance: Cents): AccountChangeResult {
  throw new Error('Not implemented');
}
