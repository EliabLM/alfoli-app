import { randomUUID } from 'node:crypto';
import { findChurchOfUser } from '../src/server/churches';
import { createDb, type Db } from '../src/server/db';
import { flags } from '../src/server/flags';
import { createMinistry, inChurchOf, listFunds, listMoneyAccounts } from '../src/server/treasury';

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

export async function turnOn(email: string): Promise<void> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, user.id))!.id;
  await flags.set(owner, { key: 'table-download', enabled: true, churchId, operator: 'e2e' });
}

export const closeSeed = () => owner.$disconnect();
