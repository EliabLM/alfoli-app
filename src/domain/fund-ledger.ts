import type { MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import {
  accountBalances,
  fundBalances,
  generalFund,
  isCalendarDate,
  MAX_CONCEPT_LENGTH,
  type Entry,
  type EntryCatalogs,
  type EntryType,
  type PlannedEntry,
} from './ledger';
import { formatPesos, groupPesos, parsePesos, type Cents } from './money';
import { dayLabel } from './time';
import type { Warning } from './warnings';

export type Outflow = {
  id: string;
  fundId: string;
  date: string;
  concept: string;
  amount: Cents;
  recordedAt: Date;
};

export type PlannedOutflow = Omit<Outflow, 'id' | 'recordedAt'>;

export type OutflowInput = { date: string; concept: string; amount: string };

export type ReconciliationName = { id: string; title: string; opening: boolean };

export type FundLedgerRow = {
  id: string;
  source: 'OUTFLOW' | 'OPENING' | 'ENTRY';
  type: EntryType | 'OUTFLOW';
  date: string;
  concept: string;
  amount: Cents;
  in: Cents | null;
  out: Cents | null;
  balance: Cents;
  reconciled: boolean;
  reversed: boolean;
  reversedOn?: string;
  memberId?: string;
  reversible: boolean;
  reversal: { reason: string } | null;
  reconciliationTitle?: string;
  unsent?: true;
};

export type FundLedger = {
  rows: FundLedgerRow[];
  balance: Cents;
  negative: boolean;
};

export function isSetAside(fund: Pick<Fund, 'kind'>): boolean {
  return fund.kind === 'REGULAR' || fund.kind === 'TITHE_OF_TITHES';
}

function checkOutflow(fund: Fund, input: OutflowInput): { ok: true; outflow: PlannedOutflow } | Rejection {
  const errors: string[] = [];
  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push('La fecha no es válida.');
  const concept = input.concept.trim().replace(/\s+/g, ' ');
  if (!concept) errors.push('Falta el concepto.');
  else if (concept.length > MAX_CONCEPT_LENGTH) errors.push(`El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);
  if (errors.length > 0 || !amount.ok) return { ok: false, errors };
  return { ok: true, outflow: { fundId: fund.id, date, concept, amount: amount.cents } };
}

function fundError(fund: Fund | undefined): string | null {
  if (!fund) return 'El fondo no existe.';
  if (fund.kind === 'GENERAL') return `El fondo ${fund.name} no tiene salidas: lo que sale de él es un gasto del libro.`;
  if (!isSetAside(fund)) return `El fondo ${fund.name} no tiene salidas.`;
  return null;
}

function inactiveError(fund: Fund, what: string): string | null {
  return fund.active ? null : `El fondo «${fund.name}» está desactivado: reactívelo para ${what}.`;
}

export function planOutflow(fund: Fund | undefined, input: OutflowInput): { ok: true; outflow: PlannedOutflow } | Rejection {
  const error = fundError(fund);
  if (error || !fund) return { ok: false, errors: [error ?? 'El fondo no existe.'] };
  const inactive = inactiveError(fund, 'registrar salidas');
  if (inactive) return { ok: false, errors: [inactive] };
  return checkOutflow(fund, input);
}

export function planOutflowEdit(
  fund: Fund | undefined,
  current: Outflow,
  input: OutflowInput,
): { ok: true; outflow: PlannedOutflow } | Rejection {
  if (!fund || fund.id !== current.fundId) return { ok: false, errors: ['El fondo no existe.'] };
  const error = fundError(fund) ?? inactiveError(fund, 'corregir sus salidas');
  if (error) return { ok: false, errors: [error] };
  return checkOutflow(fund, input);
}

export function planOutflowDeletion(fund: Fund | undefined): { ok: true } | Rejection {
  const error = fund ? inactiveError(fund, 'borrar sus salidas') : 'El fondo no existe.';
  return error ? { ok: false, errors: [error] } : { ok: true };
}

export type BookChange = { before?: PlannedEntry; after?: PlannedEntry };

export function deactivatedRejection({ funds, accounts }: EntryCatalogs, { before, after }: BookChange): Rejection | null {
  const was = before ? [before] : [];
  const would = after ? [after] : [];
  const moved = (items: readonly (Fund | MoneyAccount)[], balances: (entries: PlannedEntry[]) => Map<string, Cents>) => {
    const [held, left] = [balances(was), balances(would)];
    return items.filter((item) => !item.active && (held.get(item.id) ?? 0n) !== (left.get(item.id) ?? 0n));
  };
  const general = generalFund(funds)?.id;
  const errors = [
    ...moved(funds, fundBalances).map((fund) => `El fondo «${fund.name}» está desactivado. Reactívelo para cambiar este movimiento.`),
    ...moved(accounts, (entries) => accountBalances(entries, general)).map(
      (account) => `La cuenta «${account.name}» está desactivada. Reactívela para cambiar este movimiento.`,
    ),
  ];
  return errors.length > 0 ? { ok: false, errors } : null;
}

const pesosText = (amount: Cents) => groupPesos((amount / 100n).toString());

export function outflowInput(outflow: Pick<Outflow, 'date' | 'concept' | 'amount'>): OutflowInput {
  return { date: outflow.date, concept: outflow.concept, amount: pesosText(outflow.amount) };
}

export function repeatOutflow(outflow: Pick<Outflow, 'concept' | 'amount'>, today: string): OutflowInput {
  return { date: today, concept: outflow.concept, amount: pesosText(outflow.amount) };
}

type Movement = { row: Omit<FundLedgerRow, 'balance'>; date: string; recordedAt: Date; id: string; net: Cents };

function byRealDate(a: Movement, b: Movement): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const recorded = a.recordedAt.getTime() - b.recordedAt.getTime();
  if (recorded !== 0) return recorded;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function fundLedger(
  fund: Pick<Fund, 'id'>,
  entries: readonly Entry[],
  outflows: readonly Outflow[],
  reconciliations: readonly ReconciliationName[] = [],
  openings: readonly Outflow[] = [],
): FundLedger {
  const titles = new Map(reconciliations.filter((item) => !item.opening).map((item) => [item.id, item.title]));
  const reversedOn = new Map(entries.flatMap((entry) => (entry.reversesId ? [[entry.reversesId, entry.date] as const] : [])));
  const movements: Movement[] = [];

  for (const entry of entries) {
    const net = fundBalances([entry]).get(fund.id) ?? 0n;
    if (net === 0n) continue;
    const reconciled = Boolean(entry.reconciliationId);
    const isReversal = entry.type === 'REVERSAL';
    const title = entry.type === 'FUND_TRANSFER' && entry.toFundId === fund.id && entry.reconciliationId && titles.get(entry.reconciliationId);
    movements.push({
      id: entry.id,
      date: entry.date,
      recordedAt: entry.recordedAt,
      net,
      row: {
        id: entry.id,
        source: 'ENTRY',
        type: entry.type,
        date: entry.date,
        concept: title ? `${entry.concept} · ${title}` : entry.concept,
        ...(title ? { reconciliationTitle: title } : {}),
        amount: entry.amount,
        in: net > 0n ? net : null,
        out: net < 0n ? -net : null,
        reconciled,
        reversed: reversedOn.has(entry.id),
        ...(reversedOn.has(entry.id) && { reversedOn: reversedOn.get(entry.id) }),
        ...(entry.memberId ? { memberId: entry.memberId } : {}),
        reversible: reconciled && !isReversal && !reversedOn.has(entry.id),
        reversal: isReversal ? { reason: entry.reversalReason ?? '' } : null,
      },
    });
  }

  for (const opening of openings) {
    if (opening.fundId !== fund.id) continue;
    movements.push({
      id: opening.id,
      date: opening.date,
      recordedAt: opening.recordedAt,
      net: opening.amount,
      row: {
        id: opening.id,
        source: 'OPENING',
        type: 'OPENING_BALANCE',
        date: opening.date,
        concept: opening.concept,
        amount: opening.amount,
        in: opening.amount,
        out: null,
        reconciled: false,
        reversed: false,
        reversible: false,
        reversal: null,
      },
    });
  }

  for (const outflow of outflows) {
    if (outflow.fundId !== fund.id) continue;
    movements.push({
      id: outflow.id,
      date: outflow.date,
      recordedAt: outflow.recordedAt,
      net: -outflow.amount,
      row: {
        id: outflow.id,
        source: 'OUTFLOW',
        type: 'OUTFLOW',
        date: outflow.date,
        concept: outflow.concept,
        amount: outflow.amount,
        in: null,
        out: outflow.amount,
        reconciled: false,
        reversed: false,
        reversible: false,
        reversal: null,
      },
    });
  }

  let balance = 0n;
  const rows = movements.sort(byRealDate).map((movement): FundLedgerRow => {
    balance += movement.net;
    return { ...movement.row, balance };
  });
  return { rows: rows.reverse(), balance, negative: balance < 0n };
}

export function outflowTotals(outflows: readonly Outflow[]): Map<string, Cents> {
  const totals = new Map<string, Cents>();
  for (const outflow of outflows) totals.set(outflow.fundId, (totals.get(outflow.fundId) ?? 0n) + outflow.amount);
  return totals;
}

export function outflowWarnings(
  book: { fund: Fund; entries: readonly Entry[]; outflows: readonly Outflow[]; openings?: readonly Outflow[] },
  outflow: PlannedOutflow,
): Warning[] {
  const after = fundLedger(book.fund, book.entries, book.outflows, [], book.openings).balance - outflow.amount;
  if (after >= 0n) return [];
  return [{ code: 'FUND_NEGATIVE', message: `Esta salida deja el fondo «${book.fund.name}» en ${formatPesos(after)}.` }];
}

export type FundCard = { id: string; name: string; kind: Fund['kind']; balance: Cents; last: string };

export type InactiveFund = { id: string; name: string; balance: Cents; deactivatedOn: string | null };

export type FundsOverview = { funds: FundCard[]; inactive: InactiveFund[]; total: Cents };

export function lastMovementText(row: FundLedgerRow | undefined): string {
  if (!row) return 'Sin movimientos todavía';
  const moved = row.in !== null ? `Entró ${formatPesos(row.in)}` : `Salió ${formatPesos(row.out ?? 0n)}`;
  return row.reconciliationTitle ? `${moved} · ${row.reconciliationTitle}` : `${moved} · ${row.concept} · ${dayLabel(row.date)}`;
}

export function fundsOverview(book: {
  funds: readonly Fund[];
  entries: readonly Entry[];
  outflows: readonly Outflow[];
  openings: readonly Outflow[];
  reconciliations: readonly ReconciliationName[];
  deactivatedOn: ReadonlyMap<string, string>;
}): FundsOverview {
  const setAside = book.funds
    .filter(isSetAside)
    .sort((a, b) => Number(b.kind === 'TITHE_OF_TITHES') - Number(a.kind === 'TITHE_OF_TITHES') || a.name.localeCompare(b.name, 'es'))
    .map((fund) => ({ fund, ledger: fundLedger(fund, book.entries, book.outflows, book.reconciliations, book.openings) }));
  const funds = setAside
    .filter(({ fund }) => fund.active)
    .map(({ fund: { id, name, kind }, ledger }) => ({ id, name, kind, balance: ledger.balance, last: lastMovementText(ledger.rows[0]) }));
  const inactive = setAside
    .filter(({ fund }) => !fund.active)
    .map(({ fund: { id, name }, ledger }) => ({ id, name, balance: ledger.balance, deactivatedOn: book.deactivatedOn.get(id) ?? null }));
  return { funds, inactive, total: funds.reduce((sum, fund) => sum + fund.balance, 0n) };
}
