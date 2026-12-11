/**
 * The opening balances (Saldos iniciales) of a church (spec #1, stories 19 to
 * 21). Pure: no database or framework. What each fund held in each account
 * after the last meeting on paper enters the book as entries of their own
 * type, inside the first reconciliation: it is compared with the real money
 * and closing it leaves them reconciled, like any other.
 */

import type { MoneyAccount } from './accounts';
import { deactivatedFundRejection } from './fund-ledger';
import type { Fund, Rejection } from './funds';
import { isCalendarDate, type Entry, type PlannedEntry } from './ledger';
import { parsePesos, type Cents } from './money';
import { balancesDate, openRejection, planOpen, type Reconciliation } from './reconciliation';

const OPENING_CONCEPT = 'Saldo inicial';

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

/** What the treasurer typed for one fund in one account; empty or zero means it holds nothing. */
export type OpeningBalanceInput = { fundId: string; accountId: string; amount: string };

export type OpeningBalancesPlan = {
  ok: true;
  create: PlannedEntry[];
  update: { current: Entry; next: PlannedEntry }[];
  remove: Entry[];
};

/** The pending opening balances of the book. */
const loaded = (entries: readonly Entry[]) => entries.filter((entry) => entry.type === 'OPENING_BALANCE' && !entry.reconciliationId);

const keyOf = ({ fundId, accountId }: { fundId: string; accountId: string }) => `${fundId}:${accountId}`;

const newBalance = (date: string, fundId: string, account: MoneyAccount, amount: Cents): PlannedEntry => ({
  type: 'OPENING_BALANCE',
  date,
  concept: OPENING_CONCEPT,
  amount,
  fundId,
  accountId: account.id,
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
});

/**
 * What saving the form changes: one entry per fund and account with money.
 * Saving again corrects them; a line not sent stays as it is. `date` is that of
 * the balances (the last meeting on paper), the same for all.
 */
export function planOpeningBalances(
  funds: readonly Fund[],
  meeting: (Pick<Reconciliation, 'status' | 'meetingDate'> & { opening?: boolean }) | null,
  entries: readonly Entry[],
  input: { date: string; balances: readonly OpeningBalanceInput[] },
  accounts: readonly MoneyAccount[],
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
    // Funds and accounts come from the church of the user: those of another church are not there.
    const fund = funds.find((candidate) => candidate.id === line.fundId);
    const account = accounts.find((candidate) => candidate.id === line.accountId);
    if (!fund) errors.push('El fondo no existe.');
    else if (!account) errors.push('La cuenta no existe.');
    else if (seen.has(keyOf(line))) errors.push(`El fondo «${fund.name}» viene repetido en la cuenta «${account.name}».`);
    if (!fund || !account || seen.has(keyOf(line))) continue;
    seen.add(keyOf(line));

    const parsed = line.amount.trim() ? parsePesos(line.amount, { allowZero: true }) : { ok: true as const, cents: 0n };
    if (!parsed.ok) {
      errors.push(...parsed.errors.map((error) => `${fund.name}, ${account.name}: ${error}`));
      continue;
    }
    const existing = current.get(keyOf(line));
    if (parsed.cents === 0n) {
      if (existing) plan.remove.push(existing);
      continue;
    }
    // A balance already loaded stays valid even if its fund or account was deactivated since.
    if (!existing && !fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívelo o elija otro.`);
    if (!existing && !account.active) errors.push(`La cuenta «${account.name}» está desactivada: reactívela o elija otra.`);
    const next = newBalance(date, fund.id, account, parsed.cents);
    if (!existing) plan.create.push(next);
    else if (existing.amount !== next.amount || existing.date !== next.date) plan.update.push({ current: existing, next });
  }

  if (errors.length > 0) return { ok: false, errors };
  // Correcting or removing one must not change what a deactivated fund holds (issue 225).
  const changes = [...plan.update.map(({ current: before, next: after }) => ({ before, after })), ...plan.remove.map((before) => ({ before }))];
  for (const change of changes) {
    const refused = deactivatedFundRejection(funds, change);
    if (refused) return refused;
  }
  return plan;
}

export type OpeningBalanceLine = {
  fundId: string;
  name: string;
  /** What the fund held in each account of the sheet, by id. */
  balances: Record<string, Cents>;
  total: Cents;
};

export type OpeningSheet = {
  /** The date of the balances; null while none is loaded. */
  date: string | null;
  /** Every active account, and a deactivated one that has a balance loaded, in their order. */
  accounts: MoneyAccount[];
  /** Every active fund, and an inactive one that has a balance loaded, by name. */
  lines: OpeningBalanceLine[];
  totals: { byAccount: Record<string, Cents>; total: Cents };
};

const total = (amounts: readonly Cents[]) => amounts.reduce((sum, amount) => sum + amount, 0n);

/** The pending opening balances by fund and account, as the form and the pastors read them. */
export function openingBalanceSheet(funds: readonly Fund[], entries: readonly Entry[], accounts: readonly MoneyAccount[]): OpeningSheet {
  const balances = loaded(entries);
  const shown = accounts.filter((account) => account.active || balances.some((entry) => entry.accountId === account.id));
  const held = (fundId: string, accountId: string) =>
    total(balances.filter((entry) => entry.fundId === fundId && entry.accountId === accountId).map((entry) => entry.amount));
  const lines = funds
    .filter((fund) => fund.active || balances.some((entry) => entry.fundId === fund.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((fund) => {
      const byAccount = Object.fromEntries(shown.map((account) => [account.id, held(fund.id, account.id)]));
      return { fundId: fund.id, name: fund.name, balances: byAccount, total: total(Object.values(byAccount)) };
    });
  return {
    date: balancesDate(balances),
    accounts: shown,
    lines,
    totals: {
      byAccount: Object.fromEntries(shown.map((account) => [account.id, total(lines.map((line) => line.balances[account.id]!))])),
      total: total(lines.map((line) => line.total)),
    },
  };
}
