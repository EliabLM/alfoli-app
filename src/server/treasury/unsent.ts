import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { Db } from '../db';
import { flags } from '../flags';
import { inActiveChurchOf, NotAllowedError, TreasuryError } from './context';
import { recordAccountTransfer, recordExpense, recordIncome } from './ledger';
import { recordOutflow } from './outflows';

export type { UnsentAnswer };

export const APP_UPDATED = 'La app se actualizó: revise y envíe otra vez.';

export const NOT_YOURS = 'Este registro es de otra sesión: no se envía.';

const KINDS: readonly string[] = ['INCOME', 'EXPENSE', 'ACCOUNT_TRANSFER', 'OUTFLOW'];

const readable = (item: Unsent) => KINDS.includes(item.kind) && item.deviceAt instanceof Date && !Number.isNaN(item.deviceAt.getTime());

async function saveUnsent(db: Db, userId: string, item: Unsent): Promise<string> {
  const recorded = { deviceAt: item.deviceAt };
  const { submissionId } = item;
  switch (item.kind) {
    case 'INCOME':
      return (await recordIncome(db, userId, { ...item.input, submissionId }, recorded)).id;
    case 'EXPENSE':
      return (await recordExpense(db, userId, { ...item.input, submissionId }, recorded)).id;
    case 'ACCOUNT_TRANSFER':
      return (await recordAccountTransfer(db, userId, { ...item.input, submissionId }, recorded)).id;
    case 'OUTFLOW': {
      const { fundId, ...input } = item.input;
      return (await recordOutflow(db, userId, fundId, { ...input, submissionId }, recorded)).id;
    }
    case 'MEETING':
      throw new TreasuryError([APP_UPDATED]);
  }
}

export async function receiveUnsent(db: Db, userId: string, item: Unsent, owner: string): Promise<UnsentAnswer> {
  if (!readable(item)) return { sent: false, errors: [APP_UPDATED] };
  try {
    await inActiveChurchOf(db, userId, async ({ tx, churchId }) => {
      await flags.require(tx, churchId, 'offline-mode');
      if (owner !== `${churchId}:${userId}`) throw new NotAllowedError(NOT_YOURS);
    });
    return { sent: true, entryId: await saveUnsent(db, userId, item) };
  } catch (error) {
    if (error instanceof TreasuryError && !(error instanceof NotAllowedError)) return { sent: false, errors: error.errors };
    throw error;
  }
}
