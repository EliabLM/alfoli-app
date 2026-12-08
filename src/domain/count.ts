/**
 * The count (Conteo) inside an open reconciliation (spec #1, stories 44, 45,
 * 46 and 52). Pure: no database or framework. What is counted at the meeting
 * are entries of the book like any other: they stay pending and the closing
 * takes them with the rest (ADR 0002). An envelope (sobre) is a cash tithe,
 * and the loose cash (efectivo suelto) is one cash offering per meeting.
 */

import type { Fund, Rejection } from './funds';
import { incomeKind, isCashOffering, planIncome, type Entry, type NewEntry } from './ledger';
import type { Member } from './members';
import type { Cents } from './money';
import { openRejection, pendingEntries, type Reconciliation } from './reconciliation';

type Meeting = Pick<Reconciliation, 'id' | 'status' | 'fortnight'>;

const LOOSE_CASH_CONCEPT = 'Ofrenda suelta';

const fundOfKind = (funds: readonly Fund[], kind: Fund['kind']) => funds.find((fund) => fund.kind === kind)?.id ?? '';

/** The envelope of one member, or an anonymous one: a cash tithe dated the fortnight, as the paper book (story 44; spec 113, story 22). */
export function planEnvelope(
  funds: readonly Fund[],
  members: readonly Member[],
  meeting: Meeting | null,
  input: { memberId: string; anonymous?: boolean; amount: string },
): { ok: true; entry: NewEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  return planIncome(
    funds,
    { date: meeting.fortnight, concept: '', amount: input.amount, fundId: fundOfKind(funds, 'TITHES'), channel: 'CASH', memberId: input.memberId, anonymous: input.anonymous },
    members,
  );
}

/** The loose cash as a single cash offering, marked as that of the meeting (story 45). */
export function planLooseCash(
  funds: readonly Fund[],
  meeting: Meeting | null,
  amount: string,
): { ok: true; entry: NewEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  const planned = planIncome(funds, {
    date: meeting.fortnight,
    concept: LOOSE_CASH_CONCEPT,
    amount,
    fundId: fundOfKind(funds, 'OFFERINGS'),
    channel: 'CASH',
  });
  return planned.ok ? { ok: true, entry: { ...planned.entry, looseCashOfId: meeting.id } } : planned;
}

/**
 * The loose cash already saved for a meeting. One corrected in the book to
 * another fund or channel is no longer loose cash.
 */
export function looseCashEntry(funds: readonly Fund[], entries: readonly Entry[], reconciliationId: string): Entry | null {
  return (
    entries.find(
      (entry) => entry.looseCashOfId === reconciliationId && !entry.reconciliationId && isCashOffering(funds, entry),
    ) ?? null
  );
}

export type CountLine = Pick<Entry, 'id' | 'date' | 'concept' | 'amount' | 'channel'> & {
  memberName: string | null;
  anonymous: boolean;
};

export type CountBlock = { lines: CountLine[]; total: Cents };

export type CountSheet = {
  /** The cash tithes, the last one counted first. */
  envelopes: CountBlock;
  looseCash: CountLine | null;
  /** Cash offerings recorded in the book apart from the loose cash: not to be counted twice. */
  otherCashOfferings: CountBlock;
  /** The incomes that came by transfer, already in the book (story 46). */
  transfers: CountBlock & { tithes: Cents; offerings: Cents; others: Cents };
  /** The expenses the closing will take: what was paid and the distribution decided at the meeting (story 52). */
  expenses: CountBlock;
};

const sum = (entries: readonly Entry[]): Cents => entries.reduce((total, entry) => total + entry.amount, 0n);

/** What the meeting counts, added up from the pending entries of the church. */
export function countSheet(
  funds: readonly Fund[],
  members: readonly Member[],
  entries: readonly Entry[],
  reconciliationId: string,
): CountSheet {
  const memberName = new Map(members.map((member) => [member.id, member.name]));
  const kinds = new Map(funds.map((fund) => [fund.id, incomeKind(fund)]));
  const line = ({ id, date, concept, amount, channel, memberId, anonymous }: Entry): CountLine => ({
    id,
    date,
    concept,
    amount,
    channel,
    memberName: (memberId && memberName.get(memberId)) || null,
    anonymous: anonymous === true,
  });
  const block = (chosen: readonly Entry[]): CountBlock => ({ lines: chosen.map(line), total: sum(chosen) });

  const pending = pendingEntries(entries);
  const incomes = pending.filter((entry) => entry.type === 'INCOME');
  const loose = looseCashEntry(funds, pending, reconciliationId);
  const envelopes = incomes
    .filter((entry) => entry.channel === 'CASH' && kinds.get(entry.fundId) === 'TITHE')
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const transfers = incomes.filter((entry) => entry.channel === 'TRANSFER');
  const ofKind = (kind: 'TITHE' | 'OFFERING' | 'OTHER') => sum(transfers.filter((entry) => kinds.get(entry.fundId) === kind));

  return {
    envelopes: block(envelopes),
    looseCash: loose ? line(loose) : null,
    otherCashOfferings: block(incomes.filter((entry) => entry.id !== loose?.id && isCashOffering(funds, entry))),
    transfers: { ...block(transfers), tithes: ofKind('TITHE'), offerings: ofKind('OFFERING'), others: ofKind('OTHER') },
    expenses: block(pending.filter((entry) => entry.type === 'EXPENSE')),
  };
}
