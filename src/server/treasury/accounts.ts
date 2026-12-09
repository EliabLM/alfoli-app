import type { Channel } from '@/domain/ledger';
import type { Tx } from '../tenancy';

// ---------------------------------------------------------------------------
// Cuentas (spec 155, issue 157). While the app still works with the channel,
// every entry and every real money also keeps the account of its channel. The
// migration 20261210100000_entry_accounts follows the same rule in the
// database (channel_account), and refuses an account that does not match.
// ---------------------------------------------------------------------------

/**
 * The account of each channel: Efectivo for the cash; for a transfer, the first
 * account that is not Efectivo («Nequi del tesorero», the only one until the
 * catalog of accounts arrives).
 */
export async function loadChannelAccounts(tx: Tx): Promise<Record<Channel, string>> {
  const accounts = await tx.moneyAccount.findMany({
    select: { id: true, kind: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const cash = accounts.find((account) => account.kind === 'CASH');
  const transfer = accounts.find((account) => account.kind !== 'CASH');
  if (!cash || !transfer) throw new Error('The church has no account for each channel');
  return { CASH: cash.id, TRANSFER: transfer.id };
}
