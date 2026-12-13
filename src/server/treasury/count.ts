import {
  planCountTransfer,
  planEnvelope,
  planLooseCash,
  planLooseCashCorrection,
  planLooseCashDeletion,
  type CountTransferInput,
  type LooseCashInput,
} from '@/domain/count';
import type { Entry, PlannedEntry } from '@/domain/ledger';
import { decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import { loadAccounts, shareAccounts } from './accounts';
import { asTreasurer, orThrow, type WriteContext } from './context';
import { loadFunds } from './funds';
import { entrySnapshot, loadEntries, recordOnce, removeEntry, saveEntry } from './ledger';
import { loadMembers } from './members';
import { lockReconciliation } from './reconciliations';
import type { Submitted } from './submissions';

function countOnce(
  db: Db,
  userId: string,
  kind: string,
  input: Submitted,
  plan: (context: WriteContext) => Promise<PlannedEntry>,
): Promise<Entry> {
  return asTreasurer(db, userId, (context) =>
    recordOnce(
      context,
      kind,
      input,
      async (entryId) => saveEntry(context, userId, await plan(context), entryId),
      (saved) => saved,
    ),
  );
}

export function recordEnvelope(
  db: Db,
  userId: string,
  input: Submitted & { reconciliationId: string; memberId: string; anonymous?: boolean; amount: string },
): Promise<Entry> {
  return countOnce(db, userId, 'envelope', input, async ({ tx }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const members = await loadMembers(tx);
    return orThrow(planEnvelope(await loadFunds(tx), members, meeting, input, await loadAccounts(tx))).entry;
  });
}

export function recordCountTransfer(
  db: Db,
  userId: string,
  input: CountTransferInput & Submitted & { reconciliationId: string },
): Promise<Entry> {
  return countOnce(db, userId, 'countTransfer', input, async ({ tx }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    await shareAccounts(tx, [input.accountId]);
    const members = await loadMembers(tx);
    return orThrow(planCountTransfer(await loadFunds(tx), members, meeting, input, await loadAccounts(tx))).entry;
  });
}

export function recordLooseCash(
  db: Db,
  userId: string,
  input: LooseCashInput & Submitted & { reconciliationId: string },
): Promise<Entry> {
  return countOnce(db, userId, 'looseCash', input, async ({ tx }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    return orThrow(planLooseCash(await loadFunds(tx), meeting, input, await loadAccounts(tx))).entry;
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
