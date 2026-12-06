/**
 * The ledger (Libro) of a church (spec #1, stories 22, 24, 25, 30, 32 and
 * 40). Pure: no database or framework. The treasury service loads the funds
 * and the entries of the church, asks these functions and saves the result.
 * Balances are always added up from the entries, never stored.
 */

import type { Fund, Rejection } from './funds';
import type { Member } from './members';
import { parsePesos, type Cents } from './money';

/** How the money moved: cash, kept by the pastors, or a transfer to the treasurer's account. */
export type Channel = 'CASH' | 'TRANSFER';

export const CHANNELS: readonly Channel[] = ['CASH', 'TRANSFER'];

/** Only incomes for now; expenses and transfers come with their tickets. */
export type EntryType = 'INCOME';

export type Entry = {
  id: string;
  type: EntryType;
  /** The real date of the money (YYYY-MM-DD), not the day it was recorded. */
  date: string;
  concept: string;
  /** Always positive: the type says which way it goes. */
  amount: Cents;
  fundId: string;
  channel: Channel;
  /** The member who gave it: only a tithe has one. */
  memberId: string | null;
  /** When it was recorded: orders the entries of one same date. */
  recordedAt: Date;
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

const DEFAULT_CONCEPT: Record<IncomeKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda', OTHER: '' };

export const MAX_CONCEPT_LENGTH = 200;

function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const isChannel = (value: string): value is Channel => (CHANNELS as readonly string[]).includes(value);

/** Checks an income before it is saved; every problem is reported at once. */
export function planIncome(
  funds: readonly Fund[],
  input: IncomeInput,
  members: readonly Member[] = [],
): { ok: true; entry: NewEntry } | Rejection {
  const errors: string[] = [];
  // The funds come from the church of the user: one of another church is not there.
  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const kind = fund ? incomeKind(fund) : 'OTHER';

  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push('La fecha no es válida.');

  // The concept of a tithe or an offering is filled in when left empty.
  const concept = input.concept.trim().replace(/\s+/g, ' ') || DEFAULT_CONCEPT[kind];
  if (!concept) errors.push('Falta el concepto.');
  else if (concept.length > MAX_CONCEPT_LENGTH) {
    errors.push(`El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);

  if (!input.fundId) errors.push('Elige el fondo.');
  else if (!fund) errors.push('El fondo no existe.');
  else if (!fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívalo o elige otro.`);

  if (!isChannel(input.channel)) errors.push('Elige el medio: efectivo o transferencia.');

  const memberId = input.memberId?.trim() || null;
  if (fund) {
    if (kind === 'TITHE') {
      if (!memberId) {
        errors.push('El diezmo lleva el miembro que lo dio. Si no se sabe quién fue, regístralo en Ofrendas.');
      } else {
        // The members come from the church of the user too.
        const member = members.find((candidate) => candidate.id === memberId);
        if (!member) errors.push('El miembro no existe.');
        else if (!member.active) errors.push(`El miembro «${member.name}» está inactivo: actívalo o elige otro.`);
      }
    } else if (memberId) {
      errors.push(
        kind === 'OFFERING'
          ? 'La ofrenda no se identifica con un miembro: déjala sin miembro.'
          : 'Solo el diezmo lleva miembro.',
      );
    }
  }

  if (errors.length > 0 || !amount.ok || !fund || !isChannel(input.channel)) return { ok: false, errors };
  return {
    ok: true,
    entry: { type: 'INCOME', date, concept, amount: amount.cents, fundId: fund.id, channel: input.channel, memberId },
  };
}

/** One line of the ledger, as the paper book: Fecha | Concepto | Ingreso | Gasto | Saldo. */
export type LedgerRow = {
  id: string;
  date: string;
  concept: string;
  fundName: string;
  channel: Channel;
  income: Cents | null;
  expense: Cents | null;
  /** The member of a tithe. The name is read from the catalog, so it is never copied into the entry. */
  memberId: string | null;
  memberName: string | null;
  /** The balance of the whole book after this line. */
  balance: Cents;
};

export type Ledger = {
  rows: LedgerRow[];
  /** Active funds, and inactive ones that still hold money, by name. */
  byFund: { fundId: string; name: string; balance: Cents }[];
  byChannel: { channel: Channel; balance: Cents }[];
  total: Cents;
};

/** What an entry adds to its fund and its channel. */
function signedAmount(entry: Entry): Cents {
  switch (entry.type) {
    case 'INCOME':
      return entry.amount;
  }
}

function byRealDate(a: Entry, b: Entry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const recorded = a.recordedAt.getTime() - b.recordedAt.getTime();
  if (recorded !== 0) return recorded;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The ledger with its balances, added up from the entries. */
export function ledger(funds: readonly Fund[], entries: readonly Entry[], members: readonly Member[] = []): Ledger {
  const fundBalance = new Map<string, Cents>();
  const channelBalance = new Map<Channel, Cents>(CHANNELS.map((channel) => [channel, 0n]));
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const memberName = new Map(members.map((member) => [member.id, member.name]));

  let total = 0n;
  const rows = [...entries].sort(byRealDate).map((entry): LedgerRow => {
    const amount = signedAmount(entry);
    total += amount;
    fundBalance.set(entry.fundId, (fundBalance.get(entry.fundId) ?? 0n) + amount);
    channelBalance.set(entry.channel, (channelBalance.get(entry.channel) ?? 0n) + amount);
    return {
      id: entry.id,
      date: entry.date,
      concept: entry.concept,
      fundName: fundName.get(entry.fundId) ?? '',
      channel: entry.channel,
      income: amount >= 0n ? amount : null,
      expense: amount < 0n ? -amount : null,
      memberId: entry.memberId,
      memberName: (entry.memberId && memberName.get(entry.memberId)) || null,
      balance: total,
    };
  });

  const byFund = funds
    .filter((fund) => fund.active || (fundBalance.get(fund.id) ?? 0n) !== 0n)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((fund) => ({ fundId: fund.id, name: fund.name, balance: fundBalance.get(fund.id) ?? 0n }));

  return {
    rows,
    byFund,
    byChannel: CHANNELS.map((channel) => ({ channel, balance: channelBalance.get(channel) ?? 0n })),
    total,
  };
}
