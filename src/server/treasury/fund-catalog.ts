import { randomUUID } from 'node:crypto';
import { fundLedger, fundsOverview, type FundsOverview } from '@/domain/fund-ledger';
import { FUND_NAME_TAKEN, planFundActive, planNewFund, type Fund } from '@/domain/funds';
import { decimalFromCents } from '@/domain/money';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { addFundLineItem, setFundLineItemsActive } from './catalogs';
import { asTreasurer, inChurchOf, orTaken, orThrow } from './context';
import { FUND_FIELDS, fundSnapshot, loadFunds, saveFundChange } from './funds';
import { loadEntries } from './ledger';
import { loadOpenings, loadOutflows, loadReconciliationNames } from './outflows';

// ---------------------------------------------------------------------------
// The screen Fondos (issue 172 of spec 168): the set-aside funds with their
// balances, and what changes their line item along with them. A fund is born
// with its transfer line item, and both are deactivated and reactivated
// together, in one transaction with their audit entries.
// ---------------------------------------------------------------------------

/** The day each fund was last deactivated, as the audit log has it: the fund itself does not keep it. */
async function loadDeactivationDays(tx: Tx): Promise<Map<string, string>> {
  const logged = await tx.auditLog.findMany({
    where: { action: 'fund.deactivated' },
    orderBy: { seq: 'asc' },
    select: { entityId: true, createdAt: true },
  });
  // The last one wins.
  return new Map(logged.map(({ entityId, createdAt }) => [entityId, localDate(createdAt)]));
}

/** The set-aside funds of the user's church with their balances. Treasurer and pastors read it. */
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

/**
 * Creates a fund with its transfer line item, so it shows in the next
 * distribution, and with what it already had on paper, if anything, as its
 * first entry, dated today.
 */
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

/**
 * Locks the fund until the transaction ends. A movement being saved in it
 * holds it through its foreign key, so the balance is added up after it.
 */
async function lockFund(tx: Tx, fundId: string): Promise<void> {
  // Compared as text, so an id that is not a UUID is just a fund that is not there.
  await tx.$queryRaw`SELECT id FROM funds WHERE id::text = ${fundId} FOR UPDATE`;
}

/**
 * Deactivates a fund that has nothing, or reactivates it; its line item goes
 * with it, so a deactivated fund does not show in the distribution.
 */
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
