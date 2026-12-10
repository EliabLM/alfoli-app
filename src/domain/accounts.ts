/**
 * The accounts (Cuentas) of a church (spec 155): where the money is, each with
 * its own balance. Every church has the account Efectivo, kept by the pastors
 * and told by its kind; the others (a Nequi, a bank account) are digital.
 * Pure: no database or framework. The balances are added up in ./ledger.ts.
 */

import type { Rejection } from './funds';
import type { Channel } from './ledger';
import { formatPesos, type Cents } from './money';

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

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

const NOT_FOUND = 'La cuenta no existe.';

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** Two names are the same whatever the capitals or accents, as the unique index of the accounts folds them. */
const fold = (name: string) => cleanName(name).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

const sameName = (accounts: readonly MoneyAccount[], name: string, selfId?: string) =>
  accounts.find((account) => account.id !== selfId && fold(account.name) === fold(name));

const taken = (other: MoneyAccount) => `Ya hay una cuenta «${other.name}». Use otro nombre.`;

/** Error for the shape of a name, or null. */
function nameError(name: string): string | null {
  if (!name) return 'Escriba el nombre de la cuenta.';
  if (name.length > MAX_ACCOUNT_NAME_LENGTH) return `El nombre de la cuenta debe tener como máximo ${MAX_ACCOUNT_NAME_LENGTH} caracteres.`;
  return null;
}

export function planNewAccount(accounts: readonly MoneyAccount[], input: { name: string }): NewAccountResult {
  const name = cleanName(input.name);
  const error = nameError(name);
  if (error) return reject(error);
  const other = sameName(accounts, name);
  if (other) {
    return reject(other.active ? taken(other) : `Ya hay una cuenta desactivada «${other.name}». Reactívela en vez de crear otra.`);
  }
  return { ok: true, account: { name, kind: 'REGULAR', active: true } };
}

/** Efectivo is fixed: every church has it under that name. */
export function planAccountRename(accounts: readonly MoneyAccount[], id: string, newName: string): AccountChangeResult {
  const account = accounts.find((candidate) => candidate.id === id);
  if (!account) return reject(NOT_FOUND);
  if (account.kind === 'CASH') return reject('La cuenta Efectivo no se renombra.');
  const name = cleanName(newName);
  const error = nameError(name);
  if (error) return reject(error);
  const other = sameName(accounts, name, account.id);
  if (other) return reject(taken(other));
  return { ok: true, before: account, after: { ...account, name } };
}

/**
 * An account is deactivated only when it holds nothing, so no money is left out
 * of sight; `balance` is what the book says it holds. Efectivo never is.
 */
export function planAccountActive(accounts: readonly MoneyAccount[], id: string, active: boolean, balance: Cents): AccountChangeResult {
  const account = accounts.find((candidate) => candidate.id === id);
  if (!account) return reject(NOT_FOUND);
  if (!active) {
    if (account.kind === 'CASH') return reject('La cuenta Efectivo no se desactiva.');
    if (balance > 0n) return reject(`No se puede desactivar: tiene ${formatPesos(balance)}. Trasládelo primero a otra cuenta.`);
    if (balance < 0n) {
      return reject(`No se puede desactivar: está en ${formatPesos(balance)}. Pásele plata de otra cuenta hasta dejarla en cero.`);
    }
  }
  return { ok: true, before: account, after: { ...account, active } };
}
