import { randomUUID } from 'node:crypto';
import { asApp } from './db';
import type { Church } from './church';

export type OldEntry = {
  type: 'INCOME' | 'EXPENSE' | 'FUND_TRANSFER' | 'ACCOUNT_TRANSFER';
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  accountId: string;
  toFundId?: string;
  toAccountId?: string;
  ministryId?: string;
};

export async function oldEntry({ churchId, treasurerId }: Pick<Church, 'churchId' | 'treasurerId'>, entry: OldEntry): Promise<string> {
  const id = randomUUID();
  await asApp({ churchId }, (client) =>
    client.query(
      `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, to_fund_id, to_account_id, ministry_id, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        churchId,
        entry.type,
        entry.date,
        entry.concept,
        entry.amount,
        entry.fundId,
        entry.accountId,
        entry.toFundId ?? null,
        entry.toAccountId ?? null,
        entry.ministryId ?? null,
        treasurerId,
      ],
    ),
  );
  return id;
}
