import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { Overwritten, UnsentMeeting } from '@/domain/unsent-meeting';
import type { Db } from '../db';
import { flags } from '../flags';
import { inActiveChurchOf, inChurchOf, NotAllowedError, TreasuryError } from './context';
import { recordAccountTransfer, recordExpense, recordIncome } from './ledger';
import { saveDistribution } from './distribution';
import { recordMember } from './members';
import { recordOutflow } from './outflows';
import { noteAttendees, noteCountedCash, noteRealMoney, openFromDevice, renameReconciliation, resolveMeeting } from './reconciliations';

export type { UnsentAnswer };

export const APP_UPDATED = 'La app se actualizó: revise y envíe otra vez.';

export const NOT_YOURS = 'Este registro es de otra sesión: no se envía.';

const KINDS: readonly string[] = ['INCOME', 'EXPENSE', 'ACCOUNT_TRANSFER', 'OUTFLOW', 'MEMBER'];

const MEETING_PARTS: readonly string[] = ['OPEN', 'TITLE', 'ATTENDEES', 'COUNTED_CASH', 'REAL_MONEY', 'DISTRIBUTION'];

const isTime = (value: unknown): value is Date => value instanceof Date && !Number.isNaN(value.getTime());

function readable(item: Unsent): boolean {
  if (!isTime(item.deviceAt)) return false;
  if (item.kind === 'MEETING') return MEETING_PARTS.includes(item.input.part) && isTime(item.input.copyAt);
  return KINDS.includes(item.kind);
}

async function receiveMeeting(db: Db, userId: string, { input, deviceAt }: UnsentMeeting): Promise<{ reconciliationId: string; overwritten: Overwritten | null }> {
  const recorded = { deviceAt, copyAt: input.copyAt };
  if (input.part === 'OPEN') return openFromDevice(db, userId, { reconciliationId: input.reconciliationId, title: input.title }, recorded);
  const reconciliationId = await inChurchOf(db, userId, ({ tx }) => resolveMeeting(tx, input.reconciliationId));
  const target = { reconciliationId };
  const save = (): Promise<Overwritten | null> => {
    switch (input.part) {
      case 'TITLE':
        return renameReconciliation(db, userId, { ...target, title: input.title }, recorded);
      case 'ATTENDEES':
        return noteAttendees(db, userId, { ...target, attendeeIds: input.attendeeIds }, recorded);
      case 'COUNTED_CASH':
        return noteCountedCash(db, userId, { ...target, amount: input.amount }, recorded);
      case 'REAL_MONEY':
        return noteRealMoney(db, userId, { ...target, accountId: input.accountId, amount: input.amount, note: input.note }, recorded);
      case 'DISTRIBUTION':
        return saveDistribution(db, userId, { ...target, lines: input.lines }, recorded);
    }
  };
  return { reconciliationId, overwritten: await save() };
}

async function saveUnsent(db: Db, userId: string, item: Unsent): Promise<UnsentAnswer> {
  const recorded = { deviceAt: item.deviceAt };
  const { submissionId } = item;
  const sent = (entryId: string): UnsentAnswer => ({ sent: true, entryId });
  switch (item.kind) {
    case 'INCOME':
      return sent((await recordIncome(db, userId, { ...item.input, submissionId }, recorded)).id);
    case 'EXPENSE':
      return sent((await recordExpense(db, userId, { ...item.input, submissionId }, recorded)).id);
    case 'ACCOUNT_TRANSFER':
      return sent((await recordAccountTransfer(db, userId, { ...item.input, submissionId }, recorded)).id);
    case 'MEMBER':
      return sent((await recordMember(db, userId, { ...item.input, id: submissionId }, recorded)).id);
    case 'OUTFLOW': {
      const { fundId, ...input } = item.input;
      return sent((await recordOutflow(db, userId, fundId, { ...input, submissionId }, recorded)).id);
    }
    case 'MEETING': {
      const { reconciliationId, overwritten } = await receiveMeeting(db, userId, item);
      return { sent: true, entryId: reconciliationId, ...(overwritten && { overwritten }) };
    }
  }
}

export async function receiveUnsent(db: Db, userId: string, item: Unsent, owner: string): Promise<UnsentAnswer> {
  if (!readable(item)) return { sent: false, errors: [APP_UPDATED] };
  try {
    await inActiveChurchOf(db, userId, async ({ tx, churchId }) => {
      await flags.require(tx, churchId, 'offline-mode');
      if (owner !== `${churchId}:${userId}`) throw new NotAllowedError(NOT_YOURS);
    });
    return await saveUnsent(db, userId, item);
  } catch (error) {
    if (error instanceof TreasuryError && !(error instanceof NotAllowedError)) return { sent: false, errors: error.errors };
    throw error;
  }
}
