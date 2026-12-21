import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church, type Church } from '@/test/church';
import { createDb } from './db';
import { createMember, getMemberPage, listFunds, recordIncome, setMemberActive } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
});

const SURNAMES = 'abcdefghijklmnopqrstuvwxyz';
const nameOf = (index: number) => `Persona ${SURNAMES[Math.floor(index / 26)]}${SURNAMES[index % 26]}`;

async function seed(userId: string, total: number) {
  for (let index = 0; index < total; index++) {
    await createMember(db, userId, { name: nameOf(index), type: 'PERSON' });
  }
}

const names = (rows: { name: string }[]) => rows.map((row) => row.name);

describe('getMemberPage', () => {
  it('serves 30 at a time and does not repeat or skip when someone is added in between', async () => {
    await seed(a.treasurerId, 35);

    const first = await getMemberPage(db, a.treasurerId);
    await createMember(db, a.treasurerId, { name: 'Aaron Nuevo', type: 'PERSON' });
    const second = await getMemberPage(db, a.treasurerId, { after: first.page.nextCursor! });

    expect(first.page.total).toBe(35);
    expect(names([...first.page.rows, ...second.page.rows])).toEqual(Array.from({ length: 35 }, (_, index) => nameOf(index)));
    expect(second.page.total).toBe(36);
    expect(second.revision).toBeGreaterThan(first.revision);
  });

  it('filters all the members, not only the first page, and counts over them', async () => {
    await seed(a.treasurerId, 31);
    const gone = await createMember(db, a.treasurerId, { name: 'Zoila Muñoz', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, gone.id, false);

    const found = await getMemberPage(db, a.treasurerId, { filters: { search: 'munoz', status: 'INACTIVE' } });

    expect(names(found.page.rows)).toEqual(['Zoila Muñoz']);
    expect(found.page.total).toBe(1);
    expect(found.counts).toEqual({ all: 1, active: 0, inactive: 1 });
    expect(found.memberCount).toBe(32);
  });

  it('adds the tithes, the last one and the total to the members of the page', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    for (const date of ['2026-11-15', '2026-12-06']) {
      await recordIncome(db, a.treasurerId, { date, concept: '', amount: '50.000', fundId: general.id, incomeClass: 'TITHE', accountId: a.cashId, memberId: ana.id });
    }

    expect((await getMemberPage(db, a.pastorId)).page.rows).toEqual([{ ...ana, titheCount: 2, lastTitheOn: '2026-12-06', total: 10_000_000n }]);
  });

  it('after saving someone far down, sends no more rows than a normal load, and that member with the tithes (#431)', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    await seed(a.treasurerId, 40);
    const normal = await getMemberPage(db, a.treasurerId);
    const saved = await createMember(db, a.treasurerId, { name: 'Zoila Prueba', type: 'PERSON' });
    await recordIncome(db, a.treasurerId, { date: '2026-12-06', concept: '', amount: '50.000', fundId: general.id, incomeClass: 'TITHE', accountId: a.cashId, memberId: saved.id });

    const reload = await getMemberPage(db, a.treasurerId, { size: normal.page.rows.length, showing: saved.id });

    expect(reload.page.rows).toHaveLength(30);
    expect(names(reload.page.rows)).toEqual(names(normal.page.rows));
    expect(reload.saved).toEqual({ row: { ...saved, titheCount: 1, lastTitheOn: '2026-12-06', total: 5_000_000n }, position: 40 });
    for (const userId of [b.treasurerId, b.pastorId]) {
      expect((await getMemberPage(db, userId, { showing: saved.id })).saved).toBeUndefined();
    }
  });

  it('keeps one church apart from the other', async () => {
    await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const theirs = await createMember(db, b.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });

    const mine = await getMemberPage(db, a.treasurerId, { filters: { search: 'prueba' }, showing: theirs.id });

    expect(names(mine.page.rows)).toEqual(['Ana Prueba']);
    expect(mine.memberCount).toBe(1);
    expect(mine.saved).toBeUndefined();
  });
});
