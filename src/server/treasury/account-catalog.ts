import { randomUUID } from 'node:crypto';
import { planAccountActive, planAccountRename, planNewAccount, type AccountChangeResult, type MoneyAccount } from '@/domain/accounts';
import { accountBalances, generalFund } from '@/domain/ledger';
import type { Cents } from '@/domain/money';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, withBalances, type AccountWithBalance } from './accounts';
import { asTreasurer, changedFields, inChurchOf, orTaken, orThrow, type WriteContext } from './context';
import { loadFunds } from './funds';
import { loadEntries } from './ledger';

const ENTITY = 'MoneyAccount';

export type AccountCatalog = { accounts: AccountWithBalance[]; total: Cents };

export function getAccountCatalog(db: Db, userId: string): Promise<AccountCatalog> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const accounts = withBalances(await loadAccounts(tx), await loadEntries(tx), await loadFunds(tx));
    return { accounts, total: accounts.reduce((sum, account) => sum + account.balance, 0n) };
  });
}

const snapshot = ({ name, active }: Pick<MoneyAccount, 'name' | 'active'>) => ({ name, active });

const orRepeated = <T>(name: string, write: () => Promise<T>) => orTaken(`Ya hay una cuenta «${name}». Use otro nombre.`, write);

export function createMoneyAccount(db: Db, userId: string, input: { name: string }): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { account } = orThrow(planNewAccount(await loadAccounts(tx), input));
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

async function saveChange(
  { tx, log }: WriteContext,
  action: 'renamed' | 'activated' | 'deactivated',
  result: AccountChangeResult,
): Promise<MoneyAccount> {
  const { before, after } = orThrow(result);
  const { data, previous } = changedFields(before, after);
  if (Object.keys(data).length === 0) return before;
  const account = await orRepeated(after.name, () =>
    tx.moneyAccount.update({ where: { id: before.id }, data, select: { id: true, name: true, kind: true, active: true } }),
  );
  await log({
    action: `moneyAccount.${action}`,
    entity: ENTITY,
    entityId: account.id,
    before: snapshot({ ...account, ...previous }),
    after: snapshot(account),
  });
  return account;
}

export function renameMoneyAccount(db: Db, userId: string, accountId: string, name: string): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(context, 'renamed', planAccountRename(await loadAccounts(context.tx), accountId, name)),
  );
}

async function lockAccount(tx: Tx, accountId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM money_accounts WHERE id::text = ${accountId} FOR UPDATE`;
}

export function setMoneyAccountActive(db: Db, userId: string, accountId: string, active: boolean): Promise<MoneyAccount> {
  return asTreasurer(db, userId, async (context) => {
    await lockAccount(context.tx, accountId);
    const general = generalFund(await loadFunds(context.tx))?.id;
    const balance = accountBalances(await loadEntries(context.tx), general).get(accountId) ?? 0n;
    const result = planAccountActive(await loadAccounts(context.tx), accountId, active, balance);
    return saveChange(context, active ? 'activated' : 'deactivated', result);
  });
}
