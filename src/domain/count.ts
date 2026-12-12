import { cashAccount, type MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import { bookAmount, generalFund, incomeKind, isCashOffering, planIncome, type Entry, type IncomeKind, type PlannedEntry } from './ledger';
import type { Member } from './members';
import { formatPesos, parsePesos, type Cents } from './money';
import { openRejection, pendingEntries, type Reconciliation } from './reconciliation';

type Meeting = Pick<Reconciliation, 'id' | 'status' | 'fortnight'>;

const NOTHING = /^[\s$0.]*$/;

export const LOOSE_CASH_CONCEPT = 'Ofrenda suelta';

const general = (funds: readonly Fund[]) => generalFund(funds)?.id ?? '';

const cashOf = (accounts: readonly MoneyAccount[]) => cashAccount(accounts)?.id ?? '';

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
      fundId: general(funds),
      incomeClass: 'TITHE',
      accountId: cashOf(accounts),
      memberId: input.memberId,
      anonymous: input.anonymous,
    },
  );
}

const NO_ACCOUNT_ERROR = 'Elija la cuenta a la que llegó.';

const NO_AMOUNT_ERROR = 'Escriba un monto mayor que cero.';

export type CountTransferInput = {
  kind: string;
  memberId: string;
  anonymous?: boolean;
  concept: string;
  amount: string;
  accountId: string;
};

export function countTransferProblems(input: CountTransferInput): { member?: string; amount?: string; account?: string } {
  return {
    ...(input.kind === 'TITHE' && !input.memberId && !input.anonymous && { member: 'Elija el miembro o marque Anónimo.' }),
    ...(NOTHING.test(input.amount) && { amount: NO_AMOUNT_ERROR }),
    ...(!input.accountId && { account: NO_ACCOUNT_ERROR }),
  };
}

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
  const digital = accounts.find((account) => account.id === input.accountId && account.active && account.kind !== 'CASH');
  if (!digital) return { ok: false, errors: [NO_ACCOUNT_ERROR] };
  const tithe = input.kind === 'TITHE';
  const planned = planIncome(
    { funds, accounts, members },
    {
      date: meeting.fortnight,
      concept: tithe ? '' : input.concept,
      amount: input.amount,
      fundId: general(funds),
      incomeClass: input.kind,
      accountId: digital.id,
      memberId: tithe ? input.memberId : '',
      anonymous: tithe && input.anonymous,
    },
  );
  return planned.ok ? { ok: true, entry: { ...planned.entry, countedTransferOfId: meeting.id } } : planned;
}

export type LooseCashInput = { amount: string; concept: string };

export function planLooseCash(
  funds: readonly Fund[],
  meeting: Meeting | null,
  input: LooseCashInput,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: PlannedEntry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (NOTHING.test(input.amount)) return { ok: false, errors: [NO_AMOUNT_ERROR] };
  const planned = planIncome(
    { funds, accounts },
    {
      date: meeting.fortnight,
      concept: input.concept.trim() || LOOSE_CASH_CONCEPT,
      amount: input.amount,
      fundId: general(funds),
      incomeClass: 'OFFERING',
      accountId: cashOf(accounts),
    },
  );
  return planned.ok ? { ok: true, entry: { ...planned.entry, looseCashOfId: meeting.id } } : planned;
}

export function looseCashEntries(
  funds: readonly Fund[],
  entries: readonly Entry[],
  reconciliationId: string,
  accounts: readonly MoneyAccount[],
): Entry[] {
  return entries
    .filter((entry) => entry.looseCashOfId === reconciliationId && !entry.reconciliationId && isCashOffering(entry, accounts))
    .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
}

const NOT_IN_THE_COUNT: Rejection = { ok: false, errors: ['Esa ofrenda ya no está en el conteo.'] };

export function planLooseCashDeletion(
  funds: readonly Fund[],
  meeting: Meeting | null,
  current: Entry | null,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: Entry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (!current || looseCashEntries(funds, [current], meeting.id, accounts).length === 0) return NOT_IN_THE_COUNT;
  return { ok: true, entry: current };
}

export function planLooseCashCorrection(
  funds: readonly Fund[],
  meeting: Meeting | null,
  current: Entry | null,
  input: LooseCashInput,
  accounts: readonly MoneyAccount[],
): { ok: true; entry: Entry } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (!current || looseCashEntries(funds, [current], meeting.id, accounts).length === 0) return NOT_IN_THE_COUNT;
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

export type TransferLine = CountLine & { kind: IncomeKind; fundName: string; fromCount: boolean; accountName: string };

export type AccountTotal = { accountId: string; name: string; total: Cents };

export type CountSheet = {
  envelopes: CountBlock;
  looseCash: CountBlock;
  transfers: { lines: TransferLine[]; total: Cents; tithes: Cents; offerings: Cents; others: Cents; byAccount: AccountTotal[] };
  expenses: CountBlock;
};

const sum = (entries: readonly Entry[]): Cents => entries.reduce((total, entry) => total + entry.amount, 0n);

export function countSheet(
  funds: readonly Fund[],
  members: readonly Member[],
  entries: readonly Entry[],
  reconciliationId: string,
  accounts: readonly MoneyAccount[],
): CountSheet {
  const memberName = new Map(members.map((member) => [member.id, member.name]));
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

  const cash = cashOf(accounts);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const pending = pendingEntries(entries);
  const incomes = pending.filter((entry) => entry.type === 'INCOME');
  const envelopes = incomes
    .filter((entry) => entry.accountId === cash && incomeKind(entry) === 'TITHE')
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const transfers = incomes
    .filter((entry) => entry.accountId !== cash)
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const transferLine = (entry: Entry): TransferLine => ({
    ...line(entry),
    kind: incomeKind(entry),
    fundName: fundName.get(entry.fundId) ?? '',
    fromCount: entry.countedTransferOfId === reconciliationId,
    accountName: accountName.get(entry.accountId) ?? '',
  });
  const byAccount = accounts
    .filter((account) => account.id !== cash)
    .map((account) => {
      const arrived = transfers.filter((entry) => entry.accountId === account.id);
      return { account, arrived };
    })
    .filter(({ account, arrived }) => account.active || arrived.length > 0)
    .map(({ account, arrived }) => ({ accountId: account.id, name: account.name, total: sum(arrived) }));
  const ofKind = (kind: IncomeKind) => sum(transfers.filter((entry) => incomeKind(entry) === kind));

  return {
    envelopes: block(envelopes),
    looseCash: block(looseCashEntries(funds, pending, reconciliationId, accounts)),
    transfers: {
      lines: transfers.map(transferLine),
      total: sum(transfers),
      tithes: ofKind('TITHE'),
      offerings: ofKind('OFFERING'),
      others: ofKind('OTHER'),
      byAccount,
    },
    expenses: block(pending.filter((entry) => entry.type === 'EXPENSE')),
  };
}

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
  counted: Cents | null;
  envelopes: Cents;
  offerings: Cents;
  others: { total: Cents; names: string[] };
  reversals: Cents;
  registered: Cents;
  status: 'UNNOTED' | 'SQUARE' | 'MISSING' | 'EXTRA';
  difference: Cents | null;
};

export function countedCashCheck(
  funds: readonly Fund[],
  taken: readonly Entry[],
  reconciliationId: string,
  counted: Cents | null,
  accounts: readonly MoneyAccount[],
): CountedCash {
  const cash = cashOf(accounts);
  const byId = new Map(funds.map((fund) => [fund.id, fund]));
  let envelopes = 0n;
  let offerings = 0n;
  let reversals = 0n;
  const others = { total: 0n, names: [] as string[] };
  for (const entry of taken) {
    if (entry.accountId !== cash) continue;
    if (entry.type === 'REVERSAL' && entry.reversedType === 'INCOME') reversals += bookAmount(entry);
    if (entry.type !== 'INCOME') continue;
    const fund = byId.get(entry.fundId);
    if (incomeKind(entry) === 'TITHE') envelopes += entry.amount;
    else if (entry.looseCashOfId === reconciliationId && isCashOffering(entry, accounts)) offerings += entry.amount;
    else {
      others.total += entry.amount;
      others.names.push(`${entry.concept} · ${fund?.name ?? ''}`);
    }
  }
  const registered = envelopes + offerings + others.total + reversals;
  const difference = counted ? counted - registered : null;
  const status = difference === null ? 'UNNOTED' : difference === 0n ? 'SQUARE' : difference > 0n ? 'MISSING' : 'EXTRA';
  return { counted, envelopes, offerings, others, reversals, registered, status, difference };
}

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
