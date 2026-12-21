import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { createFund, deleteOutflow, getFundLedger, getFundLedgerPage, inChurchOf, listFunds, recordOutflow } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let building: { id: string };
let theirs: { id: string };

const name = (index: number) => `Salida ${String(index).padStart(2, '0')}`;

async function seed(church: Church, fundId: string, total: number, openingBalance: string) {
  await inChurchOf(db, church.treasurerId, ({ tx, churchId }) =>
    tx.fundEntry.createMany({
      data: [null, ...Array.from({ length: total }, (_, position) => position)].map((position) => ({
        id: randomUUID(),
        churchId,
        fundId,
        type: position === null ? ('OPENING_BALANCE' as const) : ('OUTFLOW' as const),
        date: new Date(Date.UTC(2026, 0, position === null ? 0 : 1 + position * 3)),
        concept: position === null ? 'Saldo inicial' : name(position + 1),
        amount: position === null ? openingBalance : '1000.00',
        recordedBy: church.treasurerId,
      })),
    }),
  );
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
  theirs = await createFund(db, b.treasurerId, { name: 'Protemplo' });
  await seed(a, building.id, 70, '900000.00');
  await seed(b, theirs.id, 2, '500000.00');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const concepts = (rows: readonly { concept: string }[]) => rows.map((row) => row.concept);
const page = (request: Parameters<typeof getFundLedgerPage>[3] = {}, userId = a.treasurerId, fundId = building.id) =>
  getFundLedgerPage(db, userId, fundId, request);
const opening = { filters: { sides: ['IN' as const] } };

describe('getFundLedgerPage (issue 262)', () => {
  it('brings 30 rows of the whole history, newest first, without repeating or skipping', async () => {
    const first = (await page())!;
    const second = (await page({ after: first.page.nextCursor! }))!;
    const third = (await page({ after: second.page.nextCursor! }))!;

    expect(first.page).toMatchObject({ total: 71 });
    expect(first.page.rows).toHaveLength(30);
    expect(concepts([...first.page.rows, ...second.page.rows]).slice(0, 60)).toEqual(Array.from({ length: 60 }, (_, index) => name(70 - index)));
    expect(third.page.rows).toHaveLength(11);
    expect(third.page.nextCursor).toBeNull();
    expect(first).toMatchObject({ fund: { id: building.id, name: 'Protemplo', active: true }, balance: 83_000_000n, movementCount: 71 });
  });

  it('filters the whole history, with each row and the fund keeping their balance', async () => {
    const january = (await page({ filters: { from: '2026-01-01', to: '2026-01-31', sides: ['OUT'] } }))!;

    expect(january.page.total).toBe(11);
    expect(january.page.rows.at(-1)).toMatchObject({ concept: name(1) });
    expect(january.page.rows.at(-1)!.balance).toBe((await page(opening))!.page.rows[0].balance - 100_000n);
    expect(january).toMatchObject({ balance: 83_000_000n, filters: { from: '2026-01-01', to: '2026-01-31', sides: ['OUT'] } });
  });

  it('says the book changed, and goes on from the same place, when an outflow is recorded or deleted in between', async () => {
    const first = (await page())!;
    const saved = await recordOutflow(db, a.treasurerId, building.id, { date: '2026-12-20', concept: 'Nueva', amount: '1.000' });
    await deleteOutflow(db, a.treasurerId, first.page.rows.at(-1)!.id);
    const second = (await page({ after: first.page.nextCursor! }))!;

    expect(second.revision).toBeGreaterThan(first.revision);
    expect(second.page.rows[0].concept).toBe(name(40));
    expect((await page({ showing: saved.id }))!.page.rows[0].concept).toBe('Nueva');
  });

  it('after saving with an old date, sends no more rows than a normal load, and that row with its balance (#431)', async () => {
    const normal = (await page())!;
    const saved = await recordOutflow(db, a.treasurerId, building.id, { date: '2025-10-30', concept: 'De otro año', amount: '7.000' });

    const reload = (await page({ size: normal.page.rows.length, showing: saved.id }))!;
    const { rows } = (await getFundLedger(db, a.treasurerId, building.id))!;

    expect(reload.page.rows).toHaveLength(30);
    expect(reload.page.rows).toEqual(rows.slice(0, 30));
    expect(reload.saved).toEqual({ row: rows.find((row) => row.id === saved.id), position: rows.length - 1 });
  });

  it('never sends the saved row of another church or of another fund (#431)', async () => {
    const other = await createFund(db, a.treasurerId, { name: 'Misiones' });
    const { rows } = (await getFundLedger(db, a.treasurerId, building.id))!;
    const oldest = rows.at(-1)!.id;

    expect((await page({ showing: oldest }))!.saved?.row.id).toBe(oldest);
    for (const [userId, fundId] of [[b.treasurerId, theirs.id], [b.pastorId, theirs.id], [a.treasurerId, other.id]]) {
      expect((await page({ showing: oldest }, userId, fundId))!.saved).toBeUndefined();
    }
    expect(await page({ showing: oldest }, b.treasurerId)).toBeNull();
  });

  it('is read the same by the pastor, and never shows the fund of another church', async () => {
    expect(await page({}, a.pastorId)).toEqual(await page());
    expect((await page({}, b.treasurerId, theirs.id))!.page.total).toBe(3);
    expect(await page({}, a.treasurerId, theirs.id)).toBeNull();
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    expect(await page({}, a.treasurerId, general.id)).toBeNull();
    expect(await page({}, a.treasurerId, 'no-es-un-id')).toBeNull();
  });
});
