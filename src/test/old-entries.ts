import { randomUUID } from 'node:crypto';
import { asApp } from './db';
import type { Church } from './church';

/**
 * An entry of a set-aside fund recorded in the book before issue 173, when the
 * Libro still took incomes, expenses and transfers of any fund. The service no
 * longer records them, so the test writes it as the app role, under RLS, with
 * the rules of the database. It is pending until a reconciliation takes it.
 */
export type OldEntry = {
  type: 'INCOME' | 'EXPENSE' | 'FUND_TRANSFER' | 'ACCOUNT_TRANSFER';
  date: string;
  concept: string;
  /** In pesos, as the column keeps it: '40000.00'. */
  amount: string;
  fundId: string;
  accountId: string;
  toFundId?: string;
  toAccountId?: string;
  /** Only an expense, and it needs one. */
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
