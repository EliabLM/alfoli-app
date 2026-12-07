/**
 * The ledger (Libro) of a church (spec #1, stories 22, 24, 25, 30, 32 and
 * 40). Pure: no database or framework. The treasury service loads the funds
 * and the entries of the church, asks these functions and saves the result.
 * Balances are always added up from the entries, never stored.
 */

import type { CatalogItem } from './catalog';
import type { Fund, Rejection } from './funds';
import type { Member } from './members';
import { groupPesos, parsePesos, type Cents } from './money';

/** How the money moved: cash, kept by the pastors, or a transfer to the treasurer's account. */
export type Channel = 'CASH' | 'TRANSFER';

export const CHANNELS: readonly Channel[] = ['CASH', 'TRANSFER'];

/**
 * Income, expense and the two transfers (traslados). A transfer is one entry
 * that moves money inside the books: it never counts as income or expense.
 */
export type EntryType = 'INCOME' | 'EXPENSE' | 'FUND_TRANSFER' | 'CHANNEL_TRANSFER';

export type Entry = {
  id: string;
  type: EntryType;
  /** The real date of the money (YYYY-MM-DD), not the day it was recorded. */
  date: string;
  concept: string;
  /** Always positive: the type says which way it goes. */
  amount: Cents;
  /** The fund of the entry; for a fund transfer, the fund of origin. */
  fundId: string;
  /** The channel of the entry; for a channel transfer, the channel of origin. */
  channel: Channel;
  /** Only a fund transfer has a fund of destination. */
  toFundId: string | null;
  /** Only a channel transfer has a channel of destination. */
  toChannel: Channel | null;
  /** The member who gave it: only a tithe has one. */
  memberId: string | null;
  /** Only an expense has a ministry (the one that spends). */
  ministryId: string | null;
  /** The optional line item (rubro) of an expense. */
  lineItemId: string | null;
  /** Payment to a person tied to the treasury: listed apart (story 27). */
  relatedParty: boolean;
  /** When it was recorded: orders the entries of one same date. */
  recordedAt: Date;
  /** The reconciliation that took it; empty while it is pending (story 36). */
  reconciliationId?: string | null;
  /** Set on the loose cash of a count: the reconciliation it was counted in (story 45). */
  looseCashOfId?: string | null;
};

export type NewEntry = Omit<Entry, 'id' | 'recordedAt'>;

/** What the treasurer typed in the form. */
export type IncomeInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  channel: string;
  /** Empty or missing when nobody is identified. */
  memberId?: string;
};

/**
 * The rule of tithe and offering (spec #1, stories 23 and 24): a tithe is an
 * income of the fund of tithes, and it carries the member who gave it; an
 * offering is an income of the fund of offerings, and it carries nobody, even
 * if it came in an envelope. Told by the kind of the fund, never by its name.
 */
export type IncomeKind = 'TITHE' | 'OFFERING' | 'OTHER';

export function incomeKind(fund: Fund): IncomeKind {
  if (fund.kind === 'TITHES') return 'TITHE';
  if (fund.kind === 'OFFERINGS') return 'OFFERING';
  return 'OTHER';
}

/** A cash offering: an income without a member, in cash, of the fund of offerings. */
export function isCashOffering(funds: readonly Fund[], entry: Pick<Entry, 'type' | 'channel' | 'fundId'>): boolean {
  const fund = funds.find((candidate) => candidate.id === entry.fundId);
  return entry.type === 'INCOME' && entry.channel === 'CASH' && fund?.kind === 'OFFERINGS';
}

const DEFAULT_CONCEPT: Record<IncomeKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda', OTHER: '' };

/**
 * The concept after the treasurer picks a fund in the income form: an empty
 * concept, or one the form wrote itself, becomes «Diezmo» or «Ofrenda» (or
 * empty again for another fund). One the treasurer typed is kept.
 */
export function conceptForFund(concept: string, previous: Fund | null, next: Fund): string {
  const written = concept.trim();
  const auto = previous ? DEFAULT_CONCEPT[incomeKind(previous)] : '';
  if (written && written !== auto) return concept;
  return DEFAULT_CONCEPT[incomeKind(next)];
}

/** What the treasurer typed in the expense form; `lineItemId` is empty when there is none. */
export type ExpenseInput = IncomeInput & { ministryId: string; lineItemId: string; relatedParty: boolean };

export const MAX_CONCEPT_LENGTH = 200;

function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const isChannel = (value: string): value is Channel => (CHANNELS as readonly string[]).includes(value);

type Basics = Pick<NewEntry, 'date' | 'concept' | 'amount'>;

/** The rules every money movement shares: real date, concept and whole pesos. */
function checkBasics(
  input: Pick<IncomeInput, 'date' | 'concept' | 'amount'>,
  errors: string[],
  defaultConcept = '',
): Basics | null {
  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push('La fecha no es válida.');

  // The concept of a tithe or an offering is filled in when left empty.
  const concept = input.concept.trim().replace(/\s+/g, ' ') || defaultConcept;
  if (!concept) errors.push('Falta el concepto.');
  else if (concept.length > MAX_CONCEPT_LENGTH) {
    errors.push(`El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);

  return errors.length === 0 && amount.ok ? { date, concept, amount: amount.cents } : null;
}

/**
 * The fund must be one of the church of the user (one of another church is
 * not there) and active. `which` names it when a movement has two ('de origen').
 */
function checkFund(funds: readonly Fund[], id: string, errors: string[], which = ''): Fund | null {
  const suffix = which ? ` ${which}` : '';
  const fund = funds.find((candidate) => candidate.id === id);
  if (!id) errors.push(`Elija el fondo${suffix}.`);
  else if (!fund) errors.push(`El fondo${suffix} no existe.`);
  else if (!fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívelo o elija otro.`);
  else return fund;
  return null;
}

const NO_CHANNEL_ERROR = 'Elija el medio: efectivo o transferencia.';

type Checked = { errors: string[]; common: Pick<NewEntry, 'date' | 'concept' | 'amount' | 'fundId' | 'channel'> | null };

/**
 * The rules of an income or an expense: the shared ones, an active fund and a
 * channel. `defaultConcept` fills an empty concept from the fund (the income
 * of tithes and offerings).
 */
function checkMovement(funds: readonly Fund[], input: IncomeInput, defaultConcept?: (fund: Fund) => string): Checked {
  const errors: string[] = [];
  const known = funds.find((candidate) => candidate.id === input.fundId);
  const basics = checkBasics(input, errors, known && defaultConcept ? defaultConcept(known) : '');
  const fund = checkFund(funds, input.fundId, errors);
  if (!isChannel(input.channel)) errors.push(NO_CHANNEL_ERROR);

  if (errors.length > 0 || !basics || !fund || !isChannel(input.channel)) return { errors, common: null };
  return { errors, common: { ...basics, fundId: fund.id, channel: input.channel } };
}

/** Checks an income before it is saved; every problem is reported at once. */
export function planIncome(
  funds: readonly Fund[],
  input: IncomeInput,
  members: readonly Member[] = [],
): { ok: true; entry: NewEntry } | Rejection {
  const { errors, common } = checkMovement(funds, input, (fund) => DEFAULT_CONCEPT[incomeKind(fund)]);

  // Only the income carries a member; an expense of the fund of tithes asks for none.
  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const kind = fund ? incomeKind(fund) : 'OTHER';
  const memberId = input.memberId?.trim() || null;
  if (fund) {
    if (kind === 'TITHE') {
      if (!memberId) {
        errors.push('El diezmo lleva el miembro que lo dio. Si no se sabe quién fue, regístrelo en Ofrendas.');
      } else {
        // The members come from the church of the user too.
        const member = members.find((candidate) => candidate.id === memberId);
        if (!member) errors.push('El miembro no existe.');
        else if (!member.active) errors.push(`El miembro «${member.name}» está inactivo: actívelo o elija otro.`);
      }
    } else if (memberId) {
      errors.push(
        kind === 'OFFERING'
          ? 'La ofrenda no se identifica con un miembro: déjela sin miembro.'
          : 'Solo el diezmo lleva miembro.',
      );
    }
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return { ok: true, entry: { type: 'INCOME', ...common, toFundId: null, toChannel: null, memberId, ministryId: null, lineItemId: null, relatedParty: false } };
}

/** Error for a catalog choice, or null if it can be used (an empty `id` is the caller's business). */
function catalogError(noun: 'ministerio' | 'rubro', items: readonly CatalogItem[], id: string): string | null {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) return `El ${noun} no existe.`;
  return item.active ? null : `El ${noun} «${item.name}» está inactivo: actívelo o elija otro.`;
}

/** Checks an expense before it is saved: an income's rules plus the ministry and the optional line item. */
export function planExpense(
  catalogs: { funds: readonly Fund[]; ministries: readonly CatalogItem[]; lineItems: readonly CatalogItem[] },
  input: ExpenseInput,
): { ok: true; entry: NewEntry } | Rejection {
  const { errors, common } = checkMovement(catalogs.funds, input);

  if (!input.ministryId) errors.push('Elija el ministerio.');
  else {
    const error = catalogError('ministerio', catalogs.ministries, input.ministryId);
    if (error) errors.push(error);
  }
  if (input.lineItemId) {
    const error = catalogError('rubro', catalogs.lineItems, input.lineItemId);
    if (error) errors.push(error);
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: 'EXPENSE',
      ...common,
      toFundId: null,
      toChannel: null,
      memberId: null,
      ministryId: input.ministryId,
      lineItemId: input.lineItemId || null,
      relatedParty: input.relatedParty,
    },
  };
}

/** What the treasurer typed to move money from one fund to another, in the channel where it sits. */
export type FundTransferInput = {
  date: string;
  concept: string;
  amount: string;
  fromFundId: string;
  toFundId: string;
  channel: string;
};

/** What the treasurer typed to move money from one channel to the other, inside one fund. */
export type ChannelTransferInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  fromChannel: string;
  toChannel: string;
};

/**
 * Checks a transfer between funds (story 28): one entry with the fund of
 * origin and the fund of destination. The channel is where the money sits, so
 * the channels' balances do not change. A fund left below zero is no reason to refuse it.
 */
export function planFundTransfer(funds: readonly Fund[], input: FundTransferInput): { ok: true; entry: NewEntry } | Rejection {
  const errors: string[] = [];
  const basics = checkBasics(input, errors);
  const from = checkFund(funds, input.fromFundId, errors, 'de origen');
  const to = checkFund(funds, input.toFundId, errors, 'de destino');
  if (input.fromFundId && input.fromFundId === input.toFundId) {
    errors.push('El fondo de origen y el de destino deben ser distintos.');
  }
  if (!isChannel(input.channel)) errors.push(NO_CHANNEL_ERROR);

  if (errors.length > 0 || !basics || !from || !to || !isChannel(input.channel)) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: 'FUND_TRANSFER',
      ...basics,
      fundId: from.id,
      toFundId: to.id,
      channel: input.channel,
      toChannel: null,
      memberId: null,
      ministryId: null,
      lineItemId: null,
      relatedParty: false,
    },
  };
}

/**
 * Checks a transfer between channels (story 29): one entry with the channel
 * of origin and the channel of destination, without changing the fund.
 */
export function planChannelTransfer(funds: readonly Fund[], input: ChannelTransferInput): { ok: true; entry: NewEntry } | Rejection {
  const errors: string[] = [];
  const basics = checkBasics(input, errors);
  const fund = checkFund(funds, input.fundId, errors);
  if (!input.fromChannel) errors.push('Elija el medio de origen.');
  else if (!isChannel(input.fromChannel)) errors.push('El medio de origen no existe.');
  if (!input.toChannel) errors.push('Elija el medio de destino.');
  else if (!isChannel(input.toChannel)) errors.push('El medio de destino no existe.');
  if (input.fromChannel && input.fromChannel === input.toChannel) {
    errors.push('El medio de origen y el de destino deben ser distintos.');
  }

  if (errors.length > 0 || !basics || !fund || !isChannel(input.fromChannel) || !isChannel(input.toChannel)) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    entry: {
      type: 'CHANNEL_TRANSFER',
      ...basics,
      fundId: fund.id,
      toFundId: null,
      channel: input.fromChannel,
      toChannel: input.toChannel,
      memberId: null,
      ministryId: null,
      lineItemId: null,
      relatedParty: false,
    },
  };
}

/** The form values of a saved entry, so the edit form starts with what is in the book. */
export function entryInput(entry: Entry): ExpenseInput {
  return {
    date: entry.date,
    concept: entry.concept,
    amount: groupPesos((entry.amount / 100n).toString()),
    fundId: entry.fundId,
    channel: entry.channel,
    memberId: entry.memberId ?? '',
    ministryId: entry.ministryId ?? '',
    lineItemId: entry.lineItemId ?? '',
    relatedParty: entry.relatedParty,
  };
}

/**
 * Checks the edit of a pending entry (spec #1, story 35). The type does not
 * change: an income stays an income, and both follow the rules of a new one.
 * A transfer is not edited here: it is deleted and recorded again.
 * A reconciled entry is not edited at all, only reversed (ADR 0002).
 */
export function planEdit(
  catalogs: {
    funds: readonly Fund[];
    members: readonly Member[];
    ministries: readonly CatalogItem[];
    lineItems: readonly CatalogItem[];
  },
  entry: Entry,
  input: ExpenseInput,
): { ok: true; entry: NewEntry } | Rejection {
  const reconciled = reconciledRejection(entry);
  if (reconciled) return reconciled;
  // What the entry already points to stays valid even if it was deactivated since: only a new choice must be active.
  const keep = <T extends { id: string; active: boolean }>(items: readonly T[], id: string | null): T[] =>
    items.map((item) => (item.id === id && id !== null ? { ...item, active: true } : item));
  const current = {
    funds: keep(catalogs.funds, entry.fundId),
    members: keep(catalogs.members, entry.memberId),
    ministries: keep(catalogs.ministries, entry.ministryId),
    lineItems: keep(catalogs.lineItems, entry.lineItemId),
  };
  if (entry.type === 'INCOME') return planIncome(current.funds, input, current.members);
  if (entry.type === 'EXPENSE') return planExpense(current, input);
  return { ok: false, errors: ['Un traslado no se edita: bórrelo y regístrelo de nuevo.'] };
}

/** A reconciled entry is never changed: it is only reversed (story 36). */
function reconciledRejection(entry: Entry): Rejection | null {
  return entry.reconciliationId
    ? { ok: false, errors: ['El movimiento ya está conciliado: no se edita ni se borra, solo se anula.'] }
    : null;
}

/** Checks the deletion of an entry: only a pending one is deleted (story 35). */
export function planDelete(entry: Entry): { ok: true } | Rejection {
  return reconciledRejection(entry) ?? { ok: true };
}

/** One line of the ledger, as the paper book: Fecha | Concepto | Ingreso | Gasto | Saldo. */
export type LedgerRow = {
  id: string;
  type: EntryType;
  date: string;
  concept: string;
  fundName: string;
  channel: Channel;
  ministryName: string | null;
  lineItemName: string | null;
  relatedParty: boolean;
  /** What the entry moves, always positive: the only figure of a transfer, which is neither income nor expense. */
  amount: Cents;
  /** Where a transfer sends the money (the row's fund and channel are its origin); null for the rest. */
  transfer: { toFundName: string | null; toChannel: Channel | null } | null;
  /** A transfer is neither income nor expense. */
  income: Cents | null;
  expense: Cents | null;
  /** The member of a tithe. The name is read from the catalog, so it is never copied into the entry. */
  memberId: string | null;
  memberName: string | null;
  /** The balance of the whole book after this line. */
  balance: Cents;
  /** Taken by a closed reconciliation: it is not edited or deleted any more. */
  reconciled: boolean;
};

export type Ledger = {
  rows: LedgerRow[];
  /** Active funds, and inactive ones that still hold money, by name. */
  byFund: { fundId: string; name: string; balance: Cents }[];
  byChannel: { channel: Channel; balance: Cents }[];
  total: Cents;
  /** The payments to related parties, listed apart (story 27), with what they add up to. */
  relatedParty: { rows: LedgerRow[]; total: Cents };
};

/** A change in the balance of one fund and one channel. */
type Effect = { fundId: string; channel: Channel; amount: Cents };

/** What an entry adds to the funds and the channels; a transfer takes from one place and gives to another. */
function effects(entry: Entry): Effect[] {
  const { fundId, channel, amount } = entry;
  switch (entry.type) {
    case 'INCOME':
      return [{ fundId, channel, amount }];
    case 'EXPENSE':
      return [{ fundId, channel, amount: -amount }];
    case 'FUND_TRANSFER':
      return [
        { fundId, channel, amount: -amount },
        { fundId: entry.toFundId ?? fundId, channel, amount },
      ];
    case 'CHANNEL_TRANSFER':
      return [
        { fundId, channel, amount: -amount },
        { fundId, channel: entry.toChannel ?? channel, amount },
      ];
  }
}

/** The balance of every fund that has entries, added up from them. */
export function fundBalances(entries: readonly Entry[]): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      balances.set(effect.fundId, (balances.get(effect.fundId) ?? 0n) + effect.amount);
    }
  }
  return balances;
}

/** What the book says there is in each channel, added up from the entries. */
export function channelBalances(entries: readonly Entry[]): Map<Channel, Cents> {
  const balances = new Map<Channel, Cents>(CHANNELS.map((channel) => [channel, 0n]));
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      balances.set(effect.channel, (balances.get(effect.channel) ?? 0n) + effect.amount);
    }
  }
  return balances;
}

/** What an entry adds to the whole book: nothing for a transfer. */
function bookAmount(entry: Entry): Cents {
  switch (entry.type) {
    case 'INCOME':
      return entry.amount;
    case 'EXPENSE':
      return -entry.amount;
    default:
      return 0n;
  }
}

function byRealDate(a: Entry, b: Entry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const recorded = a.recordedAt.getTime() - b.recordedAt.getTime();
  if (recorded !== 0) return recorded;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The ledger with its balances, added up from the entries. */
export function ledger(
  funds: readonly Fund[],
  entries: readonly Entry[],
  names: {
    ministries?: readonly CatalogItem[];
    lineItems?: readonly CatalogItem[];
    members?: readonly Member[];
  } = {},
): Ledger {
  const fundBalance = new Map<string, Cents>();
  const channelBalance = channelBalances(entries);
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const ministryName = new Map((names.ministries ?? []).map((item) => [item.id, item.name]));
  const lineItemName = new Map((names.lineItems ?? []).map((item) => [item.id, item.name]));
  const memberName = new Map((names.members ?? []).map((member) => [member.id, member.name]));

  let total = 0n;
  const rows = [...entries].sort(byRealDate).map((entry): LedgerRow => {
    const amount = bookAmount(entry);
    total += amount;
    for (const effect of effects(entry)) {
      fundBalance.set(effect.fundId, (fundBalance.get(effect.fundId) ?? 0n) + effect.amount);
    }
    const isTransfer = entry.type === 'FUND_TRANSFER' || entry.type === 'CHANNEL_TRANSFER';
    return {
      id: entry.id,
      type: entry.type,
      amount: entry.amount,
      date: entry.date,
      concept: entry.concept,
      fundName: fundName.get(entry.fundId) ?? '',
      channel: entry.channel,
      ministryName: (entry.ministryId && ministryName.get(entry.ministryId)) || null,
      lineItemName: (entry.lineItemId && lineItemName.get(entry.lineItemId)) || null,
      relatedParty: entry.relatedParty,
      transfer: isTransfer
        ? { toFundName: (entry.toFundId && fundName.get(entry.toFundId)) || null, toChannel: entry.toChannel }
        : null,
      income: entry.type === 'INCOME' ? amount : null,
      expense: entry.type === 'EXPENSE' ? -amount : null,
      memberId: entry.memberId,
      memberName: (entry.memberId && memberName.get(entry.memberId)) || null,
      balance: total,
      reconciled: Boolean(entry.reconciliationId),
    };
  });

  const byFund = funds
    .filter((fund) => fund.active || (fundBalance.get(fund.id) ?? 0n) !== 0n)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((fund) => ({ fundId: fund.id, name: fund.name, balance: fundBalance.get(fund.id) ?? 0n }));

  const relatedRows = rows.filter((row) => row.relatedParty);

  return {
    rows,
    byFund,
    byChannel: CHANNELS.map((channel) => ({ channel, balance: channelBalance.get(channel) ?? 0n })),
    total,
    relatedParty: { rows: relatedRows, total: relatedRows.reduce((sum, row) => sum + (row.expense ?? 0n), 0n) },
  };
}

/** A field of the income or expense form that can be marked in red. */
export type FormField = 'amount' | 'fund' | 'member' | 'ministry' | 'channel' | 'concept';

/**
 * What the income or expense form marks in red when the treasurer taps Save,
 * before going to the server, with the words of the Design. The service checks
 * everything again; this only spares a round trip for what is plainly missing.
 */
export function formProblems(
  type: 'INCOME' | 'EXPENSE',
  input: ExpenseInput,
  funds: readonly Fund[],
): Partial<Record<FormField, string>> {
  const problems: Partial<Record<FormField, string>> = {};
  const amount = parsePesos(input.amount);
  if (!amount.ok) {
    const [error] = amount.errors;
    problems.amount = error.startsWith('El monto no puede pasar') ? error : 'Escriba un monto mayor que cero.';
  }

  const fund = funds.find((candidate) => candidate.id === input.fundId);
  if (!fund) problems.fund = 'Elija el fondo.';
  const kind = type === 'INCOME' && fund ? incomeKind(fund) : 'OTHER';
  if (kind === 'TITHE' && !input.memberId?.trim()) {
    problems.member = 'El diezmo lleva el miembro que lo dio. Si no se sabe quién fue, regístrelo en Ofrendas.';
  }
  if (type === 'EXPENSE' && !input.ministryId) problems.ministry = 'Elija el ministerio que gasta.';
  if (!isChannel(input.channel)) problems.channel = NO_CHANNEL_ERROR;
  if (!input.concept.trim() && kind === 'OTHER') problems.concept = 'Escriba el concepto.';
  return problems;
}

/** One day of the ledger, as the phone shows it. */
export type LedgerDay = { date: string; rows: LedgerRow[] };

/**
 * The ledger the most recent first (ALF-29): by real date, the last day on
 * top and, within a day, the last recorded first. Each row keeps its running
 * balance, which is added up in date order.
 */
export function ledgerByDay(rows: readonly LedgerRow[]): LedgerDay[] {
  const days: LedgerDay[] = [];
  for (const row of [...rows].reverse()) {
    const last = days.at(-1);
    if (last && last.date === row.date) last.rows.push(row);
    else days.push({ date: row.date, rows: [row] });
  }
  return days;
}
