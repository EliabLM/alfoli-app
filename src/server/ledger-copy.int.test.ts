import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { closeReconciliation, getLedgerPage, inChurchOf, listFunds, openReconciliation } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

async function churchWithPending(name: string, reconciled: number, pending: number): Promise<Church> {
  const church = await makeChurch(db, name);
  const { treasurerId, cashId } = church;
  const fundId = (await listFunds(db, treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const insert = (from: number, count: number) =>
    inChurchOf(db, treasurerId, ({ tx }) =>
      tx.entry.createMany({
        data: Array.from({ length: count }, (_, index) => ({
          id: randomUUID(),
          churchId: church.churchId,
          type: 'INCOME' as const,
          incomeClass: 'OFFERING' as const,
          date: new Date(Date.UTC(2026, 10, 1 + ((from + index) % 28))),
          fundId,
          accountId: cashId,
          amount: `${1 + from + index}000.00`,
          concept: `${name} ${from + index}`,
          recordedBy: treasurerId,
        })),
      }),
    );
  await insert(0, reconciled);
  const { id: reconciliationId } = await openReconciliation(db, treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, treasurerId, { reconciliationId, attendeeIds: [treasurerId] });
  await insert(reconciled, pending);
  return church;
}

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await churchWithPending('Iglesia A', 40, 45);
  b = await churchWithPending('Iglesia B', 5, 3);
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('the part of the Copia guardada that comes with a page of the Libro', () => {
  it('comes only when it is asked for', async () => {
    expect((await getLedgerPage(db, a.treasurerId)).copy).toBeUndefined();
  });

  it('carries every pending entry and the rows of the page, with their positions, and nothing of another church', async () => {
    const reconciledPage = await getLedgerPage(db, a.treasurerId, { filters: { status: 'RECONCILED' }, copy: true });
    const copy = reconciledPage.copy!;
    const pending = copy.rows.filter((row) => !row.reconciled);

    expect(pending).toHaveLength(45);
    expect(copy.rows.filter((row) => row.reconciled).map(({ id }) => id)).toEqual(
      [...reconciledPage.page.rows].reverse().map(({ id }) => id),
    );
    expect(Object.keys(copy.positions).sort()).toEqual(copy.rows.map(({ id }) => id).sort());
    expect(copy.revision).toBe(reconciledPage.revision);
    expect(copy.total).toBe(reconciledPage.total);
    expect(copy.rows.every((row) => row.concept.startsWith('Iglesia A'))).toBe(true);
  });

  it('is the same for a pastor, who only reads', async () => {
    const treasurer = (await getLedgerPage(db, a.treasurerId, { copy: true })).copy!;
    const pastor = (await getLedgerPage(db, a.pastorId, { copy: true })).copy!;

    expect(pastor.rows.map(({ id }) => id)).toEqual(treasurer.rows.map(({ id }) => id));
    const other = (await getLedgerPage(db, b.pastorId, { copy: true })).copy!.rows;
    expect(other).toHaveLength(8);
    expect(other.every((row) => row.concept.startsWith('Iglesia B'))).toBe(true);
  });
});
