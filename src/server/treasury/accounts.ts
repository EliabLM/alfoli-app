import type { MoneyAccount } from '@/domain/accounts';
import type { Cents } from '@/domain/money';
import type { Fund } from '@/domain/funds';
import { accountBalances, generalFund, type Entry } from '@/domain/ledger';
import type { Tx } from '../tenancy';

export async function loadAccounts(tx: Tx): Promise<MoneyAccount[]> {
  const accounts = await tx.moneyAccount.findMany({
    select: { id: true, name: true, kind: true, active: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return [...accounts.filter((account) => account.kind === 'CASH'), ...accounts.filter((account) => account.kind !== 'CASH')];
}

export async function shareAccounts(tx: Tx, accountIds: readonly (string | null | undefined)[]): Promise<void> {
  for (const id of [...new Set(accountIds)].sort()) {
    if (id) await tx.$queryRaw`SELECT id FROM money_accounts WHERE id::text = ${id} FOR SHARE`;
  }
}

export type AccountWithBalance = MoneyAccount & { balance: Cents };

export function withBalances(accounts: readonly MoneyAccount[], entries: readonly Entry[], funds: readonly Fund[]): AccountWithBalance[] {
  const balances = accountBalances(entries, generalFund(funds)?.id);
  return accounts.map((account) => ({ ...account, balance: balances.get(account.id) ?? 0n }));
}
