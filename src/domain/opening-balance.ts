import type { MoneyAccount } from './accounts';
import { deactivatedRejection } from './fund-ledger';
import type { Fund, Rejection } from './funds';
import { isCalendarDate, type Entry, type PlannedEntry } from './ledger';
import { parsePesos, type Cents } from './money';
import { balancesDate, OPENING_TITLE, openRejection, planOpen, type Reconciliation } from './reconciliation';

const OPENING_CONCEPT = 'Saldo inicial';

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

export function planOpenOpening(
  reconciliations: readonly Pick<Reconciliation, 'status'>[],
  now: Date,
): { ok: true; reconciliation: Pick<Reconciliation, 'meetingDate' | 'fortnight'> & { title: string; opening: true } } | Rejection {
  if (reconciliations.length > 0) return reject('Los saldos iniciales son la primera conciliación: ya no se pueden cargar.');
  const planned = planOpen(reconciliations, now);
  return planned.ok ? { ok: true, reconciliation: { ...planned.reconciliation, title: OPENING_TITLE, opening: true } } : planned;
}

export type OpeningBalanceInput = { fundId: string; accountId: string; amount: string };

export type OpeningBalancesPlan = {
  ok: true;
  create: PlannedEntry[];
  update: { current: Entry; next: PlannedEntry }[];
  remove: Entry[];
};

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
    if (!existing && !fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívelo o elija otro.`);
    if (!existing && !account.active) errors.push(`La cuenta «${account.name}» está desactivada: reactívela o elija otra.`);
    const next = newBalance(date, fund.id, account, parsed.cents);
    if (!existing) plan.create.push(next);
    else if (existing.amount !== next.amount || existing.date !== next.date) plan.update.push({ current: existing, next });
  }

  if (errors.length > 0) return { ok: false, errors };
  const changes = [...plan.update.map(({ current: before, next: after }) => ({ before, after })), ...plan.remove.map((before) => ({ before }))];
  for (const change of changes) {
    const refused = deactivatedRejection({ funds, accounts }, change);
    if (refused) return refused;
  }
  return plan;
}

export type OpeningBalanceLine = {
  fundId: string;
  name: string;
  balances: Record<string, Cents>;
  total: Cents;
};

export type OpeningSheet = {
  date: string | null;
  accounts: MoneyAccount[];
  lines: OpeningBalanceLine[];
  totals: { byAccount: Record<string, Cents>; total: Cents };
};

const total = (amounts: readonly Cents[]) => amounts.reduce((sum, amount) => sum + amount, 0n);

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
