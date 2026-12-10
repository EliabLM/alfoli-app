import type { MoneyAccount } from '@/domain/accounts';
import type { Cents } from '@/domain/money';
import { accountBalances, type Entry } from '@/domain/ledger';
import type { Tx } from '../tenancy';

// ---------------------------------------------------------------------------
// Cuentas (spec 155). Every entry is in one account; while the channel lives
// (until issue 161) it also keeps the channel of its account. The migration
// 20261210100000_entry_accounts follows the same rule in the database
// (channel_account), and refuses an account that does not match.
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

/** Each account with what the book says it holds. */
export function withBalances(accounts: readonly MoneyAccount[], entries: readonly Entry[]): AccountWithBalance[] {
  const balances = accountBalances(entries);
  return accounts.map((account) => ({ ...account, balance: balances.get(account.id) ?? 0n }));
}
