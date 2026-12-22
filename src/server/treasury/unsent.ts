import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { Db } from '../db';
import { flags } from '../flags';
import { inActiveChurchOf, NotAllowedError, TreasuryError } from './context';
import { recordIncome } from './ledger';

export type { UnsentAnswer };

export const APP_UPDATED = 'La app se actualizó: revise y envíe otra vez.';

export const NOT_YOURS = 'Este registro es de otra sesión: no se envía.';

const readable = (item: Unsent) => item.kind === 'INCOME' && item.deviceAt instanceof Date && !Number.isNaN(item.deviceAt.getTime());

export async function receiveUnsent(db: Db, userId: string, item: Unsent, owner: string): Promise<UnsentAnswer> {
  if (!readable(item)) return { sent: false, errors: [APP_UPDATED] };
  try {
    await inActiveChurchOf(db, userId, async ({ tx, churchId }) => {
      await flags.require(tx, churchId, 'offline-mode');
      if (owner !== `${churchId}:${userId}`) throw new NotAllowedError(NOT_YOURS);
    });
    const entry = await recordIncome(db, userId, { ...item.input, submissionId: item.submissionId }, { deviceAt: item.deviceAt });
    return { sent: true, entryId: entry.id };
  } catch (error) {
    if (error instanceof TreasuryError && !(error instanceof NotAllowedError)) return { sent: false, errors: error.errors };
    throw error;
  }
}
