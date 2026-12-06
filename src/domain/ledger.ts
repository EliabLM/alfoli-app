/**
 * The ledger (Libro) of a church (spec #1, stories 22, 24, 25, 30, 32 and
 * 40). Pure: no database or framework. The treasury service loads the funds
 * and the entries of the church, asks these functions and saves the result.
 * Balances are always added up from the entries, never stored.
 */

import type { Fund, Rejection } from './funds';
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
  /** When it was recorded: orders the entries of one same date. */
  recordedAt: Date;
};

export type NewEntry = Omit<Entry, 'id' | 'recordedAt'>;

/** What the treasurer typed in the form. */
export type IncomeInput = { date: string; concept: string; amount: string; fundId: string; channel: string };

export const MAX_CONCEPT_LENGTH = 200;

function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const isChannel = (value: string): value is Channel => (CHANNELS as readonly string[]).includes(value);

/** Checks an income before it is saved; every problem is reported at once. */
export function planIncome(funds: readonly Fund[], input: IncomeInput): { ok: true; entry: NewEntry } | Rejection {
  const errors: string[] = [];

  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push('La fecha no es válida.');

  const concept = input.concept.trim().replace(/\s+/g, ' ');
  if (!concept) errors.push('Falta el concepto.');
  else if (concept.length > MAX_CONCEPT_LENGTH) {
    errors.push(`El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);

  // The funds come from the church of the user: one of another church is not there.
  const fund = funds.find((candidate) => candidate.id === input.fundId);
  if (!input.fundId) errors.push('Elige el fondo.');
  else if (!fund) errors.push('El fondo no existe.');
  else if (!fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívalo o elige otro.`);

  if (!isChannel(input.channel)) errors.push('Elige el medio: efectivo o transferencia.');

  if (errors.length > 0 || !amount.ok || !fund || !isChannel(input.channel)) return { ok: false, errors };
  return { ok: true, entry: { type: 'INCOME', date, concept, amount: amount.cents, fundId: fund.id, channel: input.channel } };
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
export function ledger(funds: readonly Fund[], entries: readonly Entry[]): Ledger {
  const fundBalance = new Map<string, Cents>();
  const channelBalance = new Map<Channel, Cents>(CHANNELS.map((channel) => [channel, 0n]));
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));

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
