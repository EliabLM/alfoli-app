/**
 * The opening balances (Saldos iniciales) of a church (spec #1, stories 19 to
 * 21). Pure: no database or framework. What each fund held in each channel
 * after the last meeting on paper enters the book as entries of their own
 * type, inside the first reconciliation: it is compared with the real money
 * and closing it leaves them reconciled, like any other.
 */

import type { MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import { CHANNELS, isCalendarDate, type Channel, type Entry, type NewEntry } from './ledger';
import { parsePesos, type Cents } from './money';
import { balancesDate, openRejection, planOpen, type Reconciliation } from './reconciliation';

const OPENING_CONCEPT = 'Saldo inicial';

const CHANNEL_NAME: Record<Channel, string> = { CASH: 'efectivo', TRANSFER: 'transferencia' };

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

/** Opens the opening reconciliation: only a church that has held none yet. */
export function planOpenOpening(
  reconciliations: readonly Pick<Reconciliation, 'status'>[],
  now: Date,
): { ok: true; reconciliation: Pick<Reconciliation, 'meetingDate' | 'fortnight'> & { opening: true } } | Rejection {
  if (reconciliations.length > 0) return reject('Los saldos iniciales son la primera conciliación: ya no se pueden cargar.');
  const planned = planOpen(reconciliations, now);
  return planned.ok ? { ok: true, reconciliation: { ...planned.reconciliation, opening: true } } : planned;
}

/** What the treasurer typed for one fund in one channel; empty or zero means it holds nothing. */
export type OpeningBalanceInput = { fundId: string; channel?: string; accountId?: string; amount: string };

export type OpeningBalancesPlan = {
  ok: true;
  create: NewEntry[];
  update: { current: Entry; next: NewEntry }[];
  remove: Entry[];
};

/** The pending opening balances of the book. */
const loaded = (entries: readonly Entry[]) => entries.filter((entry) => entry.type === 'OPENING_BALANCE' && !entry.reconciliationId);

const keyOf = ({ fundId, channel }: { fundId: string; channel?: string }) => `${fundId}:${channel}`;

const newBalance = (date: string, fundId: string, channel: Channel, amount: Cents): NewEntry => ({
  type: 'OPENING_BALANCE',
  date,
  concept: OPENING_CONCEPT,
  amount,
  fundId,
  channel,
  toFundId: null,
  toChannel: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
});

/**
 * What saving the form changes: one entry per fund and channel with money.
 * Saving again corrects them; a line not sent stays as it is. `date` is that of
 * the balances (the last meeting on paper), the same for all.
 */
export function planOpeningBalances(
  funds: readonly Fund[],
  meeting: (Pick<Reconciliation, 'status' | 'meetingDate'> & { opening?: boolean }) | null,
  entries: readonly Entry[],
  input: { date: string; balances: readonly OpeningBalanceInput[] },
  // Not read yet.
  _accounts?: readonly MoneyAccount[],
): OpeningBalancesPlan | Rejection {
  const rejection = openRejection(meeting);
  if (rejection || !meeting) return rejection!;
  if (!meeting.opening) return reject('Los saldos iniciales solo se cargan en la primera conciliación.');

  const date = input.date.trim();
  if (!isCalendarDate(date)) return reject('La fecha no es válida.');
  if (date > meeting.meetingDate) return reject('La fecha de los saldos no puede ser posterior a la reunión.');

  const current = new Map(loaded(entries).map((entry) => [keyOf(entry), entry]));
  const seen = new Set<string>();
  const errors: string[] = [];
  const plan: OpeningBalancesPlan = { ok: true, create: [], update: [], remove: [] };

  for (const line of input.balances) {
    // The funds come from the church of the user: one of another church is not there.
    const fund = funds.find((candidate) => candidate.id === line.fundId);
    const channel = CHANNELS.find((candidate) => candidate === line.channel);
    if (!fund) errors.push('El fondo no existe.');
    else if (!channel) errors.push('Elija el medio: efectivo o transferencia.');
    else if (seen.has(keyOf(line))) errors.push(`El fondo «${fund.name}» viene repetido.`);
    if (!fund || !channel || seen.has(keyOf(line))) continue;
    seen.add(keyOf(line));

    const parsed = line.amount.trim() ? parsePesos(line.amount, { allowZero: true }) : { ok: true as const, cents: 0n };
    if (!parsed.ok) {
      errors.push(...parsed.errors.map((error) => `${fund.name}, ${CHANNEL_NAME[channel]}: ${error}`));
      continue;
    }
    const existing = current.get(keyOf(line));
    if (parsed.cents === 0n) {
      if (existing) plan.remove.push(existing);
      continue;
    }
    // A balance already loaded stays valid even if its fund was deactivated since.
    if (!existing && !fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívelo o elija otro.`);
    const next = newBalance(date, fund.id, channel, parsed.cents);
    if (!existing) plan.create.push(next);
    else if (existing.amount !== next.amount || existing.date !== next.date) plan.update.push({ current: existing, next });
  }

  return errors.length > 0 ? { ok: false, errors } : plan;
}

export type OpeningBalanceLine = Record<Channel, Cents> & { fundId: string; name: string; total: Cents };

export type OpeningSheet = {
  /** The date of the balances; null while none is loaded. */
  date: string | null;
  /** Every active fund, and an inactive one that has a balance loaded, by name. */
  lines: OpeningBalanceLine[];
  totals: Record<Channel, Cents> & { total: Cents };
};

/** The pending opening balances by fund and channel, as the form and the pastors read them. */
export function openingBalanceSheet(funds: readonly Fund[], entries: readonly Entry[], _accounts?: readonly MoneyAccount[]): OpeningSheet {
  const balances = loaded(entries);
  const amount = (fundId: string, channel: Channel) =>
    balances.filter((entry) => entry.fundId === fundId && entry.channel === channel).reduce((sum, entry) => sum + entry.amount, 0n);
  const lines = funds
    .filter((fund) => fund.active || balances.some((entry) => entry.fundId === fund.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((fund) => {
      const [cash, transfer] = [amount(fund.id, 'CASH'), amount(fund.id, 'TRANSFER')];
      return { fundId: fund.id, name: fund.name, CASH: cash, TRANSFER: transfer, total: cash + transfer };
    });
  const sum = (key: Channel | 'total') => lines.reduce((total, line) => total + line[key], 0n);
  return {
    date: balancesDate(balances),
    lines,
    totals: { CASH: sum('CASH'), TRANSFER: sum('TRANSFER'), total: sum('total') },
  };
}
