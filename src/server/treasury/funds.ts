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
import { asTreasurer, changedFields, inChurchOf, orTaken, orThrow, type WriteContext } from './context';

export const FUND_FIELDS = { id: true, name: true, kind: true, active: true, restricted: true } as const;

export function fundSnapshot({ name, kind, active, restricted }: Fund) {
  return { name, kind, active, restricted };
}

export async function loadFunds(tx: Tx): Promise<Fund[]> {
  const funds = await tx.fund.findMany({ select: FUND_FIELDS });
  return funds.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export async function lockFund(tx: Tx, fundId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM funds WHERE id::text = ${fundId} FOR UPDATE`;
}

const setAsideIds = async (tx: Tx): Promise<string[]> => (await loadFunds(tx)).filter(isSetAside).map((fund) => fund.id);

export async function lockSetAsideFunds(tx: Tx, fundIds: readonly (string | null | undefined)[]): Promise<void> {
  const setAside = new Set(await setAsideIds(tx));
  for (const id of [...new Set(fundIds)].sort()) {
    if (id && setAside.has(id)) await lockFund(tx, id);
  }
}

export async function shareSetAsideFunds(tx: Tx): Promise<void> {
  for (const id of (await setAsideIds(tx)).sort()) {
    await tx.$queryRaw`SELECT id FROM funds WHERE id::text = ${id} FOR SHARE`;
  }
}

export function listFunds(db: Db, userId: string): Promise<Fund[]> {
  return inChurchOf(db, userId, ({ tx }) => loadFunds(tx));
}

export async function saveFundChange(
  { tx, log }: WriteContext,
  result: FundChangeResult,
  action: (before: Fund, after: Fund) => string,
): Promise<Fund> {
  const { before, after } = orThrow(result);
  const { data, previous } = changedFields(before, after);
  if (Object.keys(data).length === 0) return before;
  const { id } = before;
  const fund = await orTaken(FUND_NAME_TAKEN, () => tx.fund.update({ where: { id }, data, select: FUND_FIELDS }));
  await log({
    action: action(before, after),
    entity: 'Fund',
    entityId: id,
    before: fundSnapshot({ ...fund, ...previous }),
    after: fundSnapshot(fund),
  });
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

export function deleteFund(db: Db, userId: string, fundId: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const entryCount =
      (await tx.entry.count({ where: { OR: [{ fundId }, { toFundId: fundId }] } })) + (await tx.fundEntry.count({ where: { fundId } }));
    const destinationOf = await tx.lineItem.findMany({ where: { toFundId: fundId }, select: { name: true }, orderBy: { name: 'asc' } });
    const { fund } = orThrow(
      planFundDeletion(await loadFunds(tx), fundId, { entryCount, destinationOf: destinationOf.map((lineItem) => lineItem.name) }),
    );
    await tx.fund.delete({ where: { id: fund.id } });
    await log({ action: 'fund.deleted', entity: 'Fund', entityId: fund.id, before: fundSnapshot(fund) });
  });
}
