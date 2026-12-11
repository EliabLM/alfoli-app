import { isSetAside } from '@/domain/fund-ledger';
import {
  FUND_NAME_TAKEN,
  planFundDeletion,
  planFundRename,
  planFundRestricted,
  type Fund,
  type FundChangeResult,
} from '@/domain/funds';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orTaken, orThrow, type WriteContext } from './context';

// ---------------------------------------------------------------------------
// Funds
// ---------------------------------------------------------------------------

export const FUND_FIELDS = { id: true, name: true, kind: true, active: true, restricted: true } as const;

/** Snapshot of a fund for the audit log. */
export function fundSnapshot({ name, kind, active, restricted }: Fund) {
  return { name, kind, active, restricted };
}

export async function loadFunds(tx: Tx): Promise<Fund[]> {
  const funds = await tx.fund.findMany({ select: FUND_FIELDS });
  return funds.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/**
 * Locks the fund until the transaction ends, so its balance and whether it is
 * active do not change underneath. A movement being saved in it holds it
 * through its foreign key too.
 */
export async function lockFund(tx: Tx, fundId: string): Promise<void> {
  // Compared as text, so an id that is not a UUID is just a fund that is not there.
  await tx.$queryRaw`SELECT id FROM funds WHERE id::text = ${fundId} FOR UPDATE`;
}

/**
 * Locks those of these funds that can be deactivated: not the General, which
 * would hold back every other write. In the order of their ids, so two changes
 * of the same funds do not wait for each other.
 */
export async function lockSetAsideFunds(tx: Tx, fundIds: readonly (string | null | undefined)[]): Promise<void> {
  const setAside = new Set((await loadFunds(tx)).filter(isSetAside).map((fund) => fund.id));
  for (const id of [...new Set(fundIds)].sort()) {
    if (id && setAside.has(id)) await lockFund(tx, id);
  }
}

/** The funds of the user's church, by name. Treasurer and pastors read them. */
export function listFunds(db: Db, userId: string): Promise<Fund[]> {
  return inChurchOf(db, userId, ({ tx }) => loadFunds(tx));
}

/** Saves a planned change to a fund and logs it; a change that changes nothing saves and logs nothing. */
export async function saveFundChange(
  { tx, log }: WriteContext,
  result: FundChangeResult,
  action: (before: Fund, after: Fund) => string,
): Promise<Fund> {
  const { before, after } = orThrow(result);
  const [was, is] = [fundSnapshot(before), fundSnapshot(after)];
  if (JSON.stringify(was) === JSON.stringify(is)) return before;
  const { id, ...data } = after;
  const fund = await orTaken(FUND_NAME_TAKEN, () => tx.fund.update({ where: { id }, data, select: FUND_FIELDS }));
  await log({ action: action(before, after), entity: 'Fund', entityId: id, before: was, after: is });
  return fund;
}

export function renameFund(db: Db, userId: string, fundId: string, name: string): Promise<Fund> {
  return asTreasurer(db, userId, async (context) =>
    saveFundChange(context, planFundRename(await loadFunds(context.tx), fundId, name), () => 'fund.renamed'),
  );
}

export function setFundRestricted(db: Db, userId: string, fundId: string, restricted: boolean): Promise<Fund> {
  return asTreasurer(db, userId, async (context) =>
    saveFundChange(context, planFundRestricted(await loadFunds(context.tx), fundId, restricted), (_, after) =>
      after.restricted ? 'fund.restricted' : 'fund.unrestricted',
    ),
  );
}

/**
 * Deletes a fund no entry uses; one with entries is only deactivated (story
 * 18). The foreign key of the entries (ON DELETE RESTRICT) backs the rule in
 * the database.
 */
export function deleteFund(db: Db, userId: string, fundId: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    // Its outflows count too: they keep a fund in the book as its entries do (issue 170).
    const entryCount = (await tx.entry.count({ where: { fundId } })) + (await tx.fundEntry.count({ where: { fundId } }));
    const destinationOf = await tx.lineItem.findMany({ where: { toFundId: fundId }, select: { name: true }, orderBy: { name: 'asc' } });
    const { fund } = orThrow(
      planFundDeletion(await loadFunds(tx), fundId, { entryCount, destinationOf: destinationOf.map((lineItem) => lineItem.name) }),
    );
    await tx.fund.delete({ where: { id: fund.id } });
    await log({ action: 'fund.deleted', entity: 'Fund', entityId: fund.id, before: fundSnapshot(fund) });
  });
}
