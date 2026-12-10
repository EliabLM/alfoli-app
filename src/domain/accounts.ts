/**
 * The accounts (Cuentas) of a church (spec 155): where the money is, each with
 * its own balance. Every church has the account Efectivo, kept by the pastors
 * and told by its kind; the others (a Nequi, a bank account) are digital.
 * Pure: no database or framework. The balances are added up in ./ledger.ts.
 */

import type { Channel } from './ledger';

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
