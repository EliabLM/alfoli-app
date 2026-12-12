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
import type { Submitted } from './submissions';

export function recordEnvelope(
  db: Db,
  userId: string,
  input: Submitted & { reconciliationId: string; memberId: string; anonymous?: boolean; amount: string },
): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const members = await loadMembers(context.tx);
    const { entry } = orThrow(planEnvelope(await loadFunds(context.tx), members, meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

export function recordCountTransfer(db: Db, userId: string, input: CountTransferInput & Submitted & { reconciliationId: string }): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const members = await loadMembers(context.tx);
    const { entry } = orThrow(planCountTransfer(await loadFunds(context.tx), members, meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

export function recordLooseCash(db: Db, userId: string, input: LooseCashInput & Submitted & { reconciliationId: string }): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const { entry } = orThrow(planLooseCash(await loadFunds(context.tx), meeting, input, await loadAccounts(context.tx)));
    return saveEntry(context, userId, entry);
  });
}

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

export function deleteLooseCash(db: Db, userId: string, input: { reconciliationId: string; entryId: string }): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const meeting = await lockReconciliation(context.tx, input.reconciliationId);
    const current = (await loadEntries(context.tx)).find((entry) => entry.id === input.entryId) ?? null;
    const { entry } = orThrow(planLooseCashDeletion(await loadFunds(context.tx), meeting, current, await loadAccounts(context.tx)));
    await removeEntry(context, entry);
  });
}
