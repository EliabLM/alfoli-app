import type { Cents } from '@/domain/money';
import type { MoneyAccount } from '@/domain/accounts';
import type { Db } from '../db';
import type { AccountWithBalance } from './accounts';

export type AccountCatalog = { accounts: AccountWithBalance[]; total: Cents };

export function getAccountCatalog(_db: Db, _userId: string): Promise<AccountCatalog> {
  throw new Error('Not implemented');
}

export function createMoneyAccount(_db: Db, _userId: string, _input: { name: string }): Promise<MoneyAccount> {
  throw new Error('Not implemented');
}

export function renameMoneyAccount(_db: Db, _userId: string, _accountId: string, _name: string): Promise<MoneyAccount> {
  throw new Error('Not implemented');
}

export function setMoneyAccountActive(_db: Db, _userId: string, _accountId: string, _active: boolean): Promise<MoneyAccount> {
  throw new Error('Not implemented');
}
