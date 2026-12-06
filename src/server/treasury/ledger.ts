import { randomUUID } from 'node:crypto';
import { ledger, planIncome, type Entry, type IncomeInput, type Ledger, type NewEntry } from '@/domain/ledger';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orThrow } from './context';
import { loadFunds } from './funds';
import { loadMembers } from './members';

// ---------------------------------------------------------------------------
// Ledger (Libro): entries and balances. Balances are added up by the domain
// on every read; the database keeps only the entries.
// ---------------------------------------------------------------------------

const ENTRY_FIELDS = {
  id: true,
  type: true,
  date: true,
  concept: true,
  amount: true,
  fundId: true,
  channel: true,
  memberId: true,
  recordedAt: true,
} as const;

/** A DATE column comes back as midnight UTC of that day. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

type EntryRow = {
  id: string;
  type: Entry['type'];
  date: Date;
  concept: string;
  amount: { toFixed(digits: number): string };
  fundId: string;
  channel: Entry['channel'];
  memberId: string | null;
  recordedAt: Date;
};

function toEntry(row: EntryRow): Entry {
  return { ...row, date: dateOnly(row.date), amount: centsFromDecimal(row.amount.toFixed(2)) };
}

async function loadEntries(tx: Tx): Promise<Entry[]> {
  return (await tx.entry.findMany({ select: ENTRY_FIELDS })).map(toEntry);
}

/**
 * What the audit log keeps of an entry: the amount as the database writes it,
 * and the member by id only. The log is append-only, so a name saved there
 * could never be removed.
 */
function entrySnapshot({ type, date, concept, amount, fundId, channel, memberId }: NewEntry) {
  return { type, date, concept, amount: decimalFromCents(amount), fundId, channel, memberId };
}

/** The ledger of the user's church with its balances. Treasurer and pastors read it. */
export function getLedger(db: Db, userId: string): Promise<Ledger> {
  return inChurchOf(db, userId, async ({ tx }) => ledger(await loadFunds(tx), await loadEntries(tx), await loadMembers(tx)));
}

/** Records an income (story 22): pending until a reconciliation takes it. */
export function recordIncome(db: Db, userId: string, input: IncomeInput): Promise<Entry> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { entry: planned } = orThrow(planIncome(await loadFunds(tx), input, await loadMembers(tx)));
    const row = await tx.entry.create({
      data: {
        id: randomUUID(),
        churchId,
        type: planned.type,
        date: new Date(`${planned.date}T00:00:00Z`),
        concept: planned.concept,
        amount: decimalFromCents(planned.amount),
        fundId: planned.fundId,
        channel: planned.channel,
        memberId: planned.memberId,
        recordedBy: userId,
      },
      select: ENTRY_FIELDS,
    });
    await log({ action: 'entry.created', entity: 'Entry', entityId: row.id, after: entrySnapshot(planned) });
    return toEntry(row);
  });
}
