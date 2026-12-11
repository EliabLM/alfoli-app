import { randomUUID } from 'node:crypto';
import { planAccountActive, planAccountRename, planNewAccount, type AccountChangeResult, type MoneyAccount } from '@/domain/accounts';
import { accountBalances, generalFund } from '@/domain/ledger';
import type { Cents } from '@/domain/money';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, withBalances, type AccountWithBalance } from './accounts';
import { asTreasurer, inChurchOf, orTaken, orThrow, type WriteContext } from './context';
import { loadFunds } from './funds';
import { loadEntries } from './ledger';

// ---------------------------------------------------------------------------
// The catalog of accounts (issue 160). Pastors read it; only the treasurer
// changes it, and every change goes to the audit log. No account is deleted.
// ---------------------------------------------------------------------------

const ENTITY = 'MoneyAccount';

/** The accounts with what each one holds of the fund General (issue 173), and all of them together: the balance of the book. */
export type AccountCatalog = { accounts: AccountWithBalance[]; total: Cents };

export function getAccountCatalog(db: Db, userId: string): Promise<AccountCatalog> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const accounts = withBalances(await loadAccounts(tx), await loadEntries(tx), await loadFunds(tx));
    return { accounts, total: accounts.reduce((sum, account) => sum + account.balance, 0n) };
  });
}

const snapshot = ({ name, active }: Pick<MoneyAccount, 'name' | 'active'>) => ({ name, active });

/** The unique index of the names said no: another one took it a moment before. */
const orRepeated = <T>(name: string, write: () => Promise<T>) => orTaken(`Ya hay una cuenta «${name}». Use otro nombre.`, write);

export function createMoneyAccount(db: Db, userId: string, input: { name: string }): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { account } = orThrow(planNewAccount(await loadAccounts(tx), input));
    // The accounts are listed in the order they were created, and the first
    // digital one is «Nequi del tesorero»: the new one goes after all of them,
    // even if the clock that dated those was ahead of this one.
    const last = await tx.moneyAccount.aggregate({ _max: { createdAt: true } });
    const createdAt = new Date(Math.max(Date.now(), (last._max.createdAt?.getTime() ?? 0) + 1));
    const created = await orRepeated(account.name, () =>
      tx.moneyAccount.create({
        data: { id: randomUUID(), churchId, ...account, createdAt },
        select: { id: true, name: true, kind: true, active: true },
      }),
    );
    await log({ action: 'moneyAccount.created', entity: ENTITY, entityId: created.id, after: snapshot(created) });
    return created;
  });
}

/** Saves a change the domain allowed; one that changes nothing writes nothing. */
async function saveChange(
  { tx, log }: WriteContext,
  action: 'renamed' | 'activated' | 'deactivated',
  result: AccountChangeResult,
): Promise<MoneyAccount> {
  const { before, after } = orThrow(result);
  if (before.name === after.name && before.active === after.active) return before;
  await orRepeated(after.name, () => tx.moneyAccount.update({ where: { id: after.id }, data: snapshot(after) }));
  await log({ action: `moneyAccount.${action}`, entity: ENTITY, entityId: after.id, before: snapshot(before), after: snapshot(after) });
  return after;
}

export function renameMoneyAccount(db: Db, userId: string, accountId: string, name: string): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(context, 'renamed', planAccountRename(await loadAccounts(context.tx), accountId, name)),
  );
}

/**
 * Locks the account until the transaction ends. An entry being saved in it
 * holds it through its foreign key, so the balance is added up after it.
 */
async function lockAccount(tx: Tx, accountId: string): Promise<void> {
  // Compared as text, so an id that is not a UUID is just an account that is not there.
  await tx.$queryRaw`SELECT id FROM money_accounts WHERE id::text = ${accountId} FOR UPDATE`;
}

export function setMoneyAccountActive(db: Db, userId: string, accountId: string, active: boolean): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async (context) => {
    await lockAccount(context.tx, accountId);
    // The money of the set-aside funds is in no account (issue 173).
    const general = generalFund(await loadFunds(context.tx))?.id;
    const balance = accountBalances(await loadEntries(context.tx), general).get(accountId) ?? 0n;
    const result = planAccountActive(await loadAccounts(context.tx), accountId, active, balance);
    return saveChange(context, active ? 'activated' : 'deactivated', result);
  });
}
