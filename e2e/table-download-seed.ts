import { randomUUID } from 'node:crypto';
import { findChurchOfUser } from '../src/server/churches';
import { createDb, type Db } from '../src/server/db';
import { flags } from '../src/server/flags';
import { createFund, createMember, createMinistry, inChurchOf, listFunds, listMoneyAccounts, recordIncome, setMemberActive, setMemberClaim } from '../src/server/treasury';

export const EXPENSES = 35;
export const NOVEMBER = 'desde=2026-11-01&hasta=2026-11-30';

const owner = createDb(process.env.DATABASE_URL!);

async function withTreasurer<T>(email: string, fn: (db: Db, userId: string) => Promise<T>): Promise<T> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await fn(db, userId);
  } finally {
    await db.$disconnect();
  }
}

export const seed = (email: string) =>
  withTreasurer(email, async (db, userId) => {
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const youth = await createMinistry(db, userId, { name: 'Jóvenes' });
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: [
          ...Array.from({ length: EXPENSES }, (_, index) => ({
            type: 'EXPENSE' as const,
            date: new Date(Date.UTC(2026, 10, 1 + (index % 30))),
            concept: `Refrigerio ${String(index + 1).padStart(2, '0')}`,
            ministryId: youth.id,
          })),
          { type: 'EXPENSE' as const, date: new Date(Date.UTC(2026, 9, 20)), concept: 'Refrigerio de octubre', ministryId: youth.id },
          { type: 'INCOME' as const, date: new Date(Date.UTC(2026, 10, 8)), concept: 'Ofrenda del culto', incomeClass: 'OFFERING' as const },
        ].map((entry, index) => ({ ...entry, id: randomUUID(), churchId, amount: `${index + 1}000.00`, fundId, accountId, recordedBy: userId })),
      }),
    );
    return { youthId: youth.id };
  });

export const FUND_OUTFLOWS = 12;

export const seedFund = (email: string) =>
  withTreasurer(email, async (db, userId) => {
    const general = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const building = await createFund(db, userId, { name: 'Protemplo inventado' });
    const strings = await createFund(db, userId, { name: 'Cuerdas inventado' });
    await inChurchOf(db, userId, async ({ tx, churchId }) => {
      await tx.fundEntry.createMany({
        data: [
          { fundId: building.id, type: 'OPENING_BALANCE' as const, date: new Date(Date.UTC(2026, 9, 31)), concept: 'Saldo inicial', amount: '1000000.00' },
          ...Array.from({ length: FUND_OUTFLOWS }, (_, index) => ({
            fundId: building.id,
            type: 'OUTFLOW' as const,
            date: new Date(Date.UTC(2026, 10, 2 + index)),
            concept: `Cemento ${String(index + 1).padStart(2, '0')}`,
            amount: `${(index + 1) * 1000}.00`,
          })),
          { fundId: building.id, type: 'OUTFLOW' as const, date: new Date(Date.UTC(2026, 11, 3)), concept: 'Pintura de diciembre', amount: '70000.00' },
          { fundId: strings.id, type: 'OUTFLOW' as const, date: new Date(Date.UTC(2026, 10, 7)), concept: 'Cuerdas del bajo', amount: '99000.00' },
        ].map((entry) => ({ ...entry, id: randomUUID(), churchId, recordedBy: userId })),
      });
      await tx.entry.create({
        data: {
          id: randomUUID(),
          churchId,
          type: 'FUND_TRANSFER',
          date: new Date(Date.UTC(2026, 10, 1)),
          concept: 'Reparto de la quincena',
          amount: '300000.00',
          fundId: general,
          toFundId: building.id,
          accountId,
          recordedBy: userId,
        },
      });
    });
    return { buildingId: building.id };
  });

export const MEMBER_NAMES = { ana: 'Ana Inventada', claim: 'Familia Rincón Inventada', plain: 'Bruno Inventado', gone: 'Ferretería Inventada' } as const;

export const seedMembers = (email: string) =>
  withTreasurer(email, async (db, userId) => {
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const ana = await createMember(db, userId, { name: MEMBER_NAMES.ana, type: 'PERSON' });
    const family = await createMember(db, userId, { name: MEMBER_NAMES.claim, type: 'FAMILY' });
    await createMember(db, userId, { name: MEMBER_NAMES.plain, type: 'PERSON' });
    const company = await createMember(db, userId, { name: MEMBER_NAMES.gone, type: 'COMPANY' });
    const tithe = (memberId: string, date: string, amount: string) =>
      recordIncome(db, userId, { date, concept: '', amount, fundId, incomeClass: 'TITHE', accountId, memberId });
    await tithe(ana.id, '2026-11-15', '50.000');
    await tithe(ana.id, '2026-12-06', '70.000');
    await tithe(family.id, '2026-12-01', '100.000');
    await setMemberActive(db, userId, company.id, false);
    return { familyId: family.id };
  });

export const markClaim = (email: string, memberId: string) => withTreasurer(email, (db, userId) => setMemberClaim(db, userId, memberId, true));

export const MEMBERS_OVER_LIMIT = 5_000;

export const seedManyMembers = (email: string) =>
  withTreasurer(email, (db, userId) =>
    inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.member.createMany({
        data: Array.from({ length: MEMBERS_OVER_LIMIT }, (_, index) => ({ id: randomUUID(), churchId, name: `Persona ${String(index).padStart(5, '0')} Inventada`, type: 'PERSON' as const, active: true })),
      }),
    ),
  );

export async function turnOnClaims(email: string): Promise<void> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, user.id))!.id;
  await flags.set(owner, { key: 'member-claim', enabled: true, churchId, operator: 'e2e' });
}

export async function turnOn(email: string): Promise<void> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, user.id))!.id;
  await flags.set(owner, { key: 'table-download', enabled: true, churchId, operator: 'e2e' });
}

export const closeSeed = () => owner.$disconnect();
