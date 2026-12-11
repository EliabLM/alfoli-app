import type { MoneyAccount } from '@/domain/accounts';
import type { Cents } from '@/domain/money';
import type { Fund } from '@/domain/funds';
import { accountBalances, generalFund, type Entry } from '@/domain/ledger';
import type { Tx } from '../tenancy';

// ---------------------------------------------------------------------------
// Cuentas (spec 155). Every entry is in one account.
// ---------------------------------------------------------------------------

/** The accounts of the church: Efectivo first, then the others in the order they were created. */
export async function loadAccounts(tx: Tx): Promise<MoneyAccount[]> {
  const accounts = await tx.moneyAccount.findMany({
    select: { id: true, name: true, kind: true, active: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return [...accounts.filter((account) => account.kind === 'CASH'), ...accounts.filter((account) => account.kind !== 'CASH')];
}

/** An account with what the book says it holds. */
export type AccountWithBalance = MoneyAccount & { balance: Cents };

/** Each account with what the book says it holds: the money of the fund General, as the others' is kept apart (issue 173). */
export function withBalances(accounts: readonly MoneyAccount[], entries: readonly Entry[], funds: readonly Fund[]): AccountWithBalance[] {
  const balances = accountBalances(entries, generalFund(funds)?.id);
  return accounts.map((account) => ({ ...account, balance: balances.get(account.id) ?? 0n }));
}
