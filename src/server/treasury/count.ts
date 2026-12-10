import {
  planCountTransfer,
  planEnvelope,
  planLooseCash,
  planLooseCashCorrection,
  planLooseCashDeletion,
  type CountTransferInput,
  type LooseCashInput,
} from '@/domain/count';
import type { Entry } from '@/domain/ledger';
import { decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import { loadAccounts } from './accounts';
import { asTreasurer, orThrow } from './context';
import { loadFunds } from './funds';
import { entrySnapshot, loadEntries, removeEntry, saveEntry } from './ledger';
import { loadMembers } from './members';
import { lockReconciliation } from './reconciliations';

// ---------------------------------------------------------------------------
// The count (Conteo) of the open reconciliation (spec #1, stories 44 and 45; spec 128).
// What it records are pending entries of the book; the closing takes them. The
// distribution (story 52) is recorded as any expense, with recordExpense.
// All lock the reconciliation, so nothing is counted into one that is closing.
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
    const { entry } = orThrow(planEnvelope(await loadFunds(context.tx), members, meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

/** Records a transfer seen in the meeting: a tithe or an offering (spec 128, stories 18 to 22). */
export function recordCountTransfer(db: Db, userId: string, input: CountTransferInput & { reconciliationId: string }): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const members = await loadMembers(context.tx);
    const { entry } = orThrow(planCountTransfer(await loadFunds(context.tx), members, meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

/** Records one cash offering of the count (spec 128, stories 10 to 13). */
export function recordLooseCash(db: Db, userId: string, input: LooseCashInput & { reconciliationId: string }): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const { entry } = orThrow(planLooseCash(await loadFunds(context.tx), meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

/** Corrects a cash offering of the count (spec 128, story 15). */
export function correctLooseCash(
  db: Db,
  userId: string,
  input: LooseCashInput & { reconciliationId: string; entryId: string },
): Promise<Entry> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const current = (await loadEntries(tx)).find((entry) => entry.id === input.entryId) ?? null;
    const { entry } = orThrow(planLooseCashCorrection(await loadFunds(tx), meeting, current, input, await loadAccounts(tx)));
    if (current!.amount === entry.amount && current!.concept === entry.concept) return current!;
    await tx.entry.update({ where: { id: entry.id }, data: { amount: decimalFromCents(entry.amount), concept: entry.concept } });
    await log({
      action: 'entry.updated',
      entity: 'Entry',
      entityId: entry.id,
      before: entrySnapshot(current!),
      after: entrySnapshot(entry),
    });
    return entry;
  });
}

/** Deletes a cash offering of the count, and nothing else (spec 128, story 15). */
export function deleteLooseCash(db: Db, userId: string, input: { reconciliationId: string; entryId: string }): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const current = (await loadEntries(context.tx)).find((entry) => entry.id === input.entryId) ?? null;
    const { entry } = orThrow(planLooseCashDeletion(await loadFunds(context.tx), meeting, current, await loadAccounts(context.tx)));
    await removeEntry(context, entry);
  });
}
