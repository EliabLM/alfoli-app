/**
 * The count (Conteo) inside an open reconciliation (spec #1, stories 44, 45,
 * 46 and 52). Pure: no database or framework. What is counted at the meeting
 * are entries of the book like any other: they stay pending and the closing
 * takes them with the rest (ADR 0002). An envelope (sobre) is a cash tithe,
 * and the loose cash (efectivo suelto) are the cash offerings without an
 * envelope, which can be noted in several parts (spec 128). The transfers can
 * be recorded here too, or beforehand in the book. The counted cash (efectivo
 * contado) is the total of bills: it is not an entry, it is only compared with
 * the incomes recorded in cash.
 */

import { cashAccount, firstDigitalAccount, type MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import { bookAmount, incomeKind, isCashOffering, planIncome, type Entry, type IncomeKind, type PlannedEntry } from './ledger';
import type { Member } from './members';
import { formatPesos, parsePesos, type Cents } from './money';
import { openRejection, pendingEntries, type Reconciliation } from './reconciliation';

type Meeting = Pick<Reconciliation, 'id' | 'status' | 'fortnight'>;

/** Nothing typed or zero. */
const NOTHING = /^[\s$0.]*$/;

/** The concept of a cash offering of the count that was not given one (spec 128, story 12). */
export const LOOSE_CASH_CONCEPT = 'Ofrenda suelta';

const fundOfKind = (funds: readonly Fund[], kind: Fund['kind']) => funds.find((fund) => fund.kind === kind)?.id ?? '';

/** The cash of the count goes to Efectivo. */
const cashOf = (accounts: readonly MoneyAccount[]) => cashAccount(accounts)?.id ?? '';

/** The envelope of one member, or an anonymous one: a cash tithe dated the fortnight, as the paper book (story 44; spec 113, story 22). */
export function planEnvelope(
  funds: readonly Fund[],
  members: readonly Member[],
  meeting: Meeting | null,
  input: { memberId: string; anonymous?: boolean; amount: string },
  accounts: readonly MoneyAccount[],
): { ok: true; entry: PlannedEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  return planIncome(
    { funds, accounts, members },
    {
      date: meeting.fortnight,
      concept: '',
      amount: input.amount,
      fundId: fundOfKind(funds, 'TITHES'),
      accountId: cashOf(accounts),
      memberId: input.memberId,
      anonymous: input.anonymous,
    },
  );
}

const NO_DIGITAL_ACCOUNT_ERROR = 'No hay cuentas digitales activas, así que no se puede anotar una transferencia.';

const NO_AMOUNT_ERROR = 'Escriba un monto mayor que cero.';

/** What the treasurer typed for a transfer of the count: `kind` says whether it is a tithe or an offering. */
export type CountTransferInput = {
  kind: string;
  memberId: string;
  anonymous?: boolean;
  concept: string;
  amount: string;
  accountId?: string;
};

/** What the form of a transfer has left to fill, by field. */
export function countTransferProblems(input: CountTransferInput): { member?: string; amount?: string; account?: string } {
  return {
    ...(input.kind === 'TITHE' && !input.memberId && !input.anonymous && { member: 'Elija el miembro o marque Anónimo.' }),
    ...(NOTHING.test(input.amount) && { amount: NO_AMOUNT_ERROR }),
  };
}

/**
 * A transfer seen in the meeting (spec 128, stories 18 to 22): a tithe of a
 * member or anonymous, or an offering, planned as an income of the book, dated
 * the fortnight and marked as recorded in the meeting. It goes to the first
 * digital account, «Nequi del tesorero», until the count asks where it came
 * (issue 159).
 */
export function planCountTransfer(
  funds: readonly Fund[],
  members: readonly Member[],
  meeting: Meeting | null,
  input: CountTransferInput,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: PlannedEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (input.kind !== 'TITHE' && input.kind !== 'OFFERING') return { ok: false, errors: ['Elija Diezmo u Ofrenda.'] };
  const problems = Object.values(countTransferProblems(input));
  if (problems.length > 0) return { ok: false, errors: problems };
  const digital = firstDigitalAccount(accounts);
  if (!digital) return { ok: false, errors: [NO_DIGITAL_ACCOUNT_ERROR] };
  const tithe = input.kind === 'TITHE';
  const planned = planIncome(
    { funds, accounts, members },
    {
      date: meeting.fortnight,
      concept: tithe ? '' : input.concept,
      amount: input.amount,
      fundId: fundOfKind(funds, tithe ? 'TITHES' : 'OFFERINGS'),
      accountId: digital.id,
      // An offering carries nobody, whatever was left chosen in the form.
      memberId: tithe ? input.memberId : '',
      anonymous: tithe && input.anonymous,
    },
  );
  return planned.ok ? { ok: true, entry: { ...planned.entry, countedTransferOfId: meeting.id } } : planned;
}

export type LooseCashInput = { amount: string; concept: string };

/** One cash offering of the count, marked as counted in the meeting (spec 128, stories 10 to 13). */
export function planLooseCash(
  funds: readonly Fund[],
  meeting: Meeting | null,
  input: LooseCashInput,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: PlannedEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  // The block says what to write.
  if (NOTHING.test(input.amount)) return { ok: false, errors: [NO_AMOUNT_ERROR] };
  const planned = planIncome(
    { funds, accounts },
    {
      date: meeting.fortnight,
      concept: input.concept.trim() || LOOSE_CASH_CONCEPT,
      amount: input.amount,
      fundId: fundOfKind(funds, 'OFFERINGS'),
      accountId: cashOf(accounts),
    },
  );
  return planned.ok ? { ok: true, entry: { ...planned.entry, looseCashOfId: meeting.id } } : planned;
}

/**
 * The cash offerings counted in a meeting, the first one first. One corrected
 * in the book to another fund or channel is no longer loose cash.
 */
export function looseCashEntries(
  funds: readonly Fund[],
  entries: readonly Entry[],
  reconciliationId: string,
  // Not read yet.
  _accounts?: readonly MoneyAccount[],
): Entry[] {
  return entries
    .filter((entry) => entry.looseCashOfId === reconciliationId && !entry.reconciliationId && isCashOffering(funds, entry))
    .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
}

const NOT_IN_THE_COUNT: Rejection = { ok: false, errors: ['Esa ofrenda ya no está en el conteo.'] };

/** The count deletes only its own cash offerings; anything else is deleted from the book. */
export function planLooseCashDeletion(
  funds: readonly Fund[],
  meeting: Meeting | null,
  current: Entry | null,
  _accounts?: readonly MoneyAccount[],
): { ok: true; entry: Entry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (!current || looseCashEntries(funds, [current], meeting.id).length === 0) return NOT_IN_THE_COUNT;
  return { ok: true, entry: current };
}

/** Corrects the amount and the concept of a cash offering of the meeting (spec 128, story 15). */
export function planLooseCashCorrection(
  funds: readonly Fund[],
  meeting: Meeting | null,
  current: Entry | null,
  input: LooseCashInput,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: Entry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (!current || looseCashEntries(funds, [current], meeting.id).length === 0) return NOT_IN_THE_COUNT;
  const planned = planLooseCash(funds, meeting, input, accounts);
  if (!planned.ok) return planned;
  const { amount, concept } = planned.entry;
  return { ok: true, entry: { ...current, amount, concept } };
}

export type CountLine = Pick<Entry, 'id' | 'date' | 'concept' | 'amount'> & {
  memberName: string | null;
  anonymous: boolean;
};

export type CountBlock = { lines: CountLine[]; total: Cents };

/** A line of the transfers: what it is, and whether it was recorded in the count or in the book. */
export type TransferLine = CountLine & { kind: IncomeKind; fundName: string; fromCount: boolean; accountName?: string };

/** What arrived in one digital account. */
export type AccountTotal = { accountId: string; name: string; total: Cents };

export type CountSheet = {
  /** The cash tithes, the last one counted first. */
  envelopes: CountBlock;
  /** The cash offerings noted in the count, the first one first (spec 128, story 14). */
  looseCash: CountBlock;
  /** The incomes that came by transfer, of the book and of the count, the last one recorded first (story 46; spec 128, story 23). */
  transfers: { lines: TransferLine[]; total: Cents; tithes: Cents; offerings: Cents; others: Cents; byAccount: AccountTotal[] };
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
  _accounts?: readonly MoneyAccount[],
): CountSheet {
  const memberName = new Map(members.map((member) => [member.id, member.name]));
  const kinds = new Map(funds.map((fund) => [fund.id, incomeKind(fund)]));
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const line = ({ id, date, concept, amount, memberId, anonymous }: Entry): CountLine => ({
    id,
    date,
    concept,
    amount,
    memberName: (memberId && memberName.get(memberId)) || null,
    anonymous: anonymous === true,
  });
  const block = (chosen: readonly Entry[]): CountBlock => ({ lines: chosen.map(line), total: sum(chosen) });

  const pending = pendingEntries(entries);
  const incomes = pending.filter((entry) => entry.type === 'INCOME');
  const envelopes = incomes
    .filter((entry) => entry.channel === 'CASH' && kinds.get(entry.fundId) === 'TITHE')
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const transfers = incomes
    .filter((entry) => entry.channel === 'TRANSFER')
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const transferLine = (entry: Entry): TransferLine => ({
    ...line(entry),
    kind: kinds.get(entry.fundId) ?? 'OTHER',
    fundName: fundName.get(entry.fundId) ?? '',
    fromCount: entry.countedTransferOfId === reconciliationId,
  });
  const ofKind = (kind: 'TITHE' | 'OFFERING' | 'OTHER') => sum(transfers.filter((entry) => kinds.get(entry.fundId) === kind));

  return {
    envelopes: block(envelopes),
    looseCash: block(looseCashEntries(funds, pending, reconciliationId)),
    transfers: {
      lines: transfers.map(transferLine),
      total: sum(transfers),
      tithes: ofKind('TITHE'),
      offerings: ofKind('OFFERING'),
      others: ofKind('OTHER'),
      byAccount: [],
    },
    expenses: block(pending.filter((entry) => entry.type === 'EXPENSE')),
  };
}

/** Reads the total of bills counted at the meeting (spec 128, stories 1, 5 and 9). */
export function planCountedCash(
  meeting: Pick<Reconciliation, 'status' | 'opening'> | null,
  amount: string,
): { ok: true; amount: Cents } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection) return rejection;
  if (meeting?.opening) return { ok: false, errors: ['La conciliación de los saldos iniciales no tiene conteo.'] };
  if (NOTHING.test(amount)) return { ok: false, errors: ['Escriba el total de billetes.'] };
  const parsed = parsePesos(amount);
  return parsed.ok ? { ok: true, amount: parsed.cents } : parsed;
}

export type CountedCash = {
  /** The bills counted; null while nothing is noted. */
  counted: Cents | null;
  /** What was recorded in cash: the cash tithes, the offerings of the count and the other incomes of the book. */
  envelopes: Cents;
  offerings: Cents;
  others: { total: Cents; names: string[] };
  /** What the cash incomes reversed take away: zero or negative. */
  reversals: Cents;
  registered: Cents;
  status: 'UNNOTED' | 'SQUARE' | 'MISSING' | 'EXTRA';
  /** Counted minus registered: positive is still to be recorded. Null while nothing is noted. */
  difference: Cents | null;
};

/**
 * Compares the counted cash with the cash incomes of a reconciliation, of any
 * fund, net of cash reversals (spec 128, stories 2 and 3). `taken` are the
 * entries it takes: the pending ones while it is open, its own once closed.
 */
export function countedCashCheck(
  funds: readonly Fund[],
  taken: readonly Entry[],
  reconciliationId: string,
  counted: Cents | null,
  _accounts?: readonly MoneyAccount[],
): CountedCash {
  const byId = new Map(funds.map((fund) => [fund.id, fund]));
  let envelopes = 0n;
  let offerings = 0n;
  let reversals = 0n;
  const others = { total: 0n, names: [] as string[] };
  for (const entry of taken) {
    if (entry.channel !== 'CASH') continue;
    if (entry.type === 'REVERSAL' && entry.reversedType === 'INCOME') reversals += bookAmount(entry);
    if (entry.type !== 'INCOME') continue;
    const fund = byId.get(entry.fundId);
    if (fund && incomeKind(fund) === 'TITHE') envelopes += entry.amount;
    else if (entry.looseCashOfId === reconciliationId && isCashOffering(funds, entry)) offerings += entry.amount;
    else {
      others.total += entry.amount;
      others.names.push(`${entry.concept} · ${fund?.name ?? ''}`);
    }
  }
  const registered = envelopes + offerings + others.total + reversals;
  // Zero counted says nothing, as nothing noted (story 9).
  const difference = counted ? counted - registered : null;
  const status = difference === null ? 'UNNOTED' : difference === 0n ? 'SQUARE' : difference > 0n ? 'MISSING' : 'EXTRA';
  return { counted, envelopes, offerings, others, reversals, registered, status, difference };
}

/** The comparison in words, as the Design writes it. */
export function countedCashMessage({ status, difference }: Pick<CountedCash, 'status' | 'difference'>): {
  title: string;
  text: string;
} {
  switch (status) {
    case 'SQUARE':
      return { title: 'Cuadra', text: 'Los billetes contados coinciden con lo registrado en efectivo.' };
    case 'MISSING':
      return {
        title: `Faltan ${formatPesos(difference!)} por registrar`,
        text: 'Contó más billetes de los que hay registrados. Revise si falta un sobre o una ofrenda.',
      };
    case 'EXTRA':
      return {
        title: `Sobran ${formatPesos(-difference!)}`,
        text: 'Hay más registrado en efectivo que billetes contados. Revise los montos.',
      };
    default:
      return { title: 'Anote el efectivo contado', text: 'Escriba el total de billetes que contó para saber si registró todo.' };
  }
}
