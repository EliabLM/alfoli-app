import { looseCashEntry, planEnvelope, planLooseCash } from '@/domain/count';
import type { Entry } from '@/domain/ledger';
import { decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import { asTreasurer, orThrow, type WriteContext } from './context';
import { loadFunds } from './funds';
import { entrySnapshot, loadEntries, saveEntry } from './ledger';
import { loadMembers } from './members';
import { lockReconciliation } from './reconciliations';

// ---------------------------------------------------------------------------
// The count (Conteo) of the open reconciliation (spec #1, stories 44 and 45).
// What it records are pending entries of the book; the closing takes them. The
// distribution (story 52) is recorded as any expense, with recordExpense.
// Both lock the reconciliation, so nothing is counted into one that is closing
// and two saves of the loose cash do not make two entries.
// ---------------------------------------------------------------------------

/** Records an envelope: a pending cash tithe of one member, or an anonymous one (story 44; spec 113, story 27). */
export function recordEnvelope(
  db: Db,
  userId: string,
  input: { reconciliationId: string; memberId: string; anonymous?: boolean; amount: string },
): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const members = await loadMembers(context.tx);
    const { entry } = orThrow(planEnvelope(await loadFunds(context.tx), members, meeting, input));
    return saveEntry(context, userId, entry);
  });
}

/**
 * Saves the loose cash of the meeting as one cash offering (story 45): the
 * first time it records it, afterwards it corrects its amount.
 */
export function saveLooseCash(db: Db, userId: string, input: { reconciliationId: string; amount: string }): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const funds = await loadFunds(context.tx);
    const { entry: planned } = orThrow(planLooseCash(funds, meeting, input.amount));
    const current = looseCashEntry(funds, await loadEntries(context.tx), meeting!.id);
    if (!current) return saveEntry(context, userId, planned);
    return correctAmount(context, current, planned.amount);
  });
}

async function correctAmount({ tx, log }: WriteContext, current: Entry, amount: Entry['amount']): Promise<Entry> {
  if (current.amount === amount) return current;
  await tx.entry.update({ where: { id: current.id }, data: { amount: decimalFromCents(amount) } });
  const corrected = { ...current, amount };
  await log({
    action: 'entry.updated',
    entity: 'Entry',
    entityId: current.id,
    before: entrySnapshot(current),
    after: entrySnapshot(corrected),
  });
  return corrected;
}
