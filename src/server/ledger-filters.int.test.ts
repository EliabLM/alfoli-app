import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { filterRows, type LedgerFilters } from '@/domain/ledger-filters';
import { createDb } from './db';
import {
  closeReconciliation,
  createLineItem,
  createMember,
  getLedger,
  getReconciliations,
  listFunds,
  listMinistries,
  openReconciliation,
  recordExpense,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

/** A church with a reconciled tithe and a pending expense, and the ids to filter them by. */
async function churchWithBook(name: string) {
  const church = await makeChurch(db, name);
  const { treasurerId } = church;
  const tithes = (await listFunds(db, treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
  const ministry = (await listMinistries(db, treasurerId, { activeOnly: true }))[0];
  const lineItem = await createLineItem(db, treasurerId, { name: 'Aseo' });
  const member = await createMember(db, treasurerId, { name: `Familia de ${name}`, type: 'FAMILY' });

  await recordIncome(db, treasurerId, {
    date: '2026-12-04',
    concept: `Diezmo ${name}`,
    amount: '100.000',
    fundId: tithes.id,
    incomeClass: 'TITHE',
    accountId: church.nequiId,
    memberId: member.id,
  });
  await openReconciliation(db, treasurerId, new Date('2026-12-06T20:00:00Z'));
  const { open } = await getReconciliations(db, treasurerId);
  await closeReconciliation(db, treasurerId, { reconciliationId: open!.id, attendeeIds: [treasurerId] });
  await recordExpense(db, treasurerId, {
    date: '2026-12-07',
    concept: `Escobas ${name}`,
    amount: '20.000',
    fundId: tithes.id,
    accountId: church.cashId,
    ministryId: ministry.id,
    lineItemId: lineItem.id,
    relatedParty: false,
  });

  return { ...church, ids: { fundId: tithes.id, ministryId: ministry.id, lineItemId: lineItem.id, memberId: member.id, accountId: church.cashId } };
}

let a: Church & { ids: Required<Pick<LedgerFilters, 'fundId' | 'ministryId' | 'lineItemId' | 'memberId' | 'accountId'>> };
let b: typeof a;

beforeEach(async () => {
  await resetDatabase();
  a = await churchWithBook('Iglesia A');
  b = await churchWithBook('Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const concepts = async (userId: string, filters: LedgerFilters) =>
  filterRows((await getLedger(db, userId)).rows, filters).map((row) => row.concept);

describe('filters over the book of a church', () => {
  it('treasurer and pastor filter the same book of their church', async () => {
    for (const userId of [a.treasurerId, a.pastorId]) {
      expect(await concepts(userId, { fundId: a.ids.fundId, status: 'RECONCILED', memberId: a.ids.memberId })).toEqual(['Diezmo Iglesia A']);
      // The closing takes the Diezmo de diezmos from the account where the tithes are.
      expect(await concepts(userId, { accountId: a.nequiId })).toEqual(['Diezmo Iglesia A', 'Traslado al Diezmo de diezmos']);
      expect(await concepts(userId, { accountId: a.cashId })).toEqual(['Escobas Iglesia A']);
      expect(await concepts(userId, { ministryId: a.ids.ministryId, lineItemId: a.ids.lineItemId, status: 'PENDING' })).toEqual([
        'Escobas Iglesia A',
      ]);
    }
  });

  it('filtering by the fund, ministry, line item, member or account of another church shows nothing of it', async () => {
    for (const userId of [b.treasurerId, b.pastorId]) {
      for (const [name, id] of Object.entries(a.ids)) {
        expect(await concepts(userId, { [name]: id })).toEqual([]);
      }
      // The state is the same word in every church: still only its own entries.
      expect(await concepts(userId, { status: 'RECONCILED' })).not.toContain('Diezmo Iglesia A');
    }
  });
});
