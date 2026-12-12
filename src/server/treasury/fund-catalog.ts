import { randomUUID } from 'node:crypto';
import { fundLedger, fundsOverview, type FundsOverview } from '@/domain/fund-ledger';
import { FUND_NAME_TAKEN, planFundActive, planNewFund, type Fund } from '@/domain/funds';
import { decimalFromCents } from '@/domain/money';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { addFundLineItem, setFundLineItemsActive } from './catalogs';
import { asTreasurer, inChurchOf, orTaken, orThrow } from './context';
import { FUND_FIELDS, fundSnapshot, loadFunds, lockFund, saveFundChange } from './funds';
import { loadEntries } from './ledger';
import { loadOpenings, loadOutflows, loadReconciliationNames } from './outflows';

async function loadDeactivationDays(tx: Tx): Promise<Map<string, string>> {
  const logged = await tx.auditLog.findMany({
    where: { action: 'fund.deactivated' },
    orderBy: { seq: 'asc' },
    select: { entityId: true, createdAt: true },
  });
  return new Map(logged.map(({ entityId, createdAt }) => [entityId, localDate(createdAt)]));
}

export function getFundsOverview(db: Db, userId: string): Promise<FundsOverview> {
  return inChurchOf(db, userId, async ({ tx }) =>
    fundsOverview({
      funds: await loadFunds(tx),
      entries: await loadEntries(tx),
      outflows: await loadOutflows(tx),
      openings: await loadOpenings(tx),
      reconciliations: await loadReconciliationNames(tx),
      deactivatedOn: await loadDeactivationDays(tx),
    }),
  );
}

export function createFund(
  db: Db,
  userId: string,
  input: { name: string; restricted?: boolean; openingBalance?: string },
  now = new Date(),
): Promise<Fund> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, churchId, log } = context;
    const { fund: planned, openingBalance } = orThrow(planNewFund(await loadFunds(tx), input));
    const fund = await orTaken(FUND_NAME_TAKEN, () =>
      tx.fund.create({ data: { id: randomUUID(), churchId, ...planned }, select: FUND_FIELDS }),
    );
    const amount = openingBalance === null ? null : decimalFromCents(openingBalance);
    if (amount) {
      await tx.fundEntry.create({
        data: {
          id: randomUUID(),
          churchId,
          fundId: fund.id,
          type: 'OPENING_BALANCE',
          date: new Date(`${localDate(now)}T00:00:00Z`),
          concept: 'Saldo inicial',
          amount,
          recordedBy: userId,
        },
      });
    }
    await log({
      action: 'fund.created',
      entity: 'Fund',
      entityId: fund.id,
      after: { ...fundSnapshot(fund), ...(amount ? { openingBalance: amount } : {}) },
    });
    await addFundLineItem(context, fund);
    return fund;
  });
}

export function setFundActive(db: Db, userId: string, fundId: string, active: boolean): Promise<Fund> {
  return asTreasurer(db, userId, async (context) => {
    const { tx } = context;
    await lockFund(tx, fundId);
    const balance = fundLedger({ id: fundId }, await loadEntries(tx), await loadOutflows(tx), [], await loadOpenings(tx)).balance;
    const fund = await saveFundChange(context, planFundActive(await loadFunds(tx), fundId, active, balance), (_, after) =>
      after.active ? 'fund.activated' : 'fund.deactivated',
    );
    await setFundLineItemsActive(context, fund.id, active);
    return fund;
  });
}
