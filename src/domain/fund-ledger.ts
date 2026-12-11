/**
 * The ledger of a set-aside fund (Libro del fondo) and the rules of its
 * outflows (Salidas), issue 170 of spec 168. Pure: no database or framework.
 * The treasury service loads the fund, the entries of the book and the
 * outflows of the church, asks these functions and saves the result.
 */

import type { Fund, Rejection } from './funds';
import { fundBalances, isCalendarDate, MAX_CONCEPT_LENGTH, type Entry, type EntryType, type PlannedEntry } from './ledger';
import { formatPesos, groupPesos, parsePesos, type Cents } from './money';
import { fortnightName } from './reconciliation';
import { dayLabel } from './time';
import type { Warning } from './warnings';

/**
 * Salida: money that leaves a set-aside fund, with its date, concept and
 * amount. It lives outside the book: no account, ministry or line item, and
 * no reconciliation takes it (ADR 0004).
 */
export type Outflow = {
  id: string;
  fundId: string;
  /** YYYY-MM-DD, the date the treasurer notes. */
  date: string;
  concept: string;
  /** Always positive. */
  amount: Cents;
  /** When it was recorded: orders the movements of one same date. */
  recordedAt: Date;
};

export type PlannedOutflow = Omit<Outflow, 'id' | 'recordedAt'>;

/** What the treasurer typed in the form of an outflow. */
export type OutflowInput = { date: string; concept: string; amount: string };

/** The reconciliations that took entries, to name the fortnight a transfer came from. */
export type ReconciliationName = { id: string; fortnight: string; opening: boolean };

/** One line of the ledger of a fund: Fecha | Concepto | Entra | Sale | Saldo. */
export type FundLedgerRow = {
  id: string;
  /** An outflow of the fund, the opening balance it was created with, or an entry of the book that moved its money. */
  source: 'OUTFLOW' | 'OPENING' | 'ENTRY';
  type: EntryType | 'OUTFLOW';
  date: string;
  concept: string;
  /** What the row moves, always positive. */
  amount: Cents;
  in: Cents | null;
  out: Cents | null;
  /** The balance of the fund after this line. */
  balance: Cents;
  /** An entry taken by a closed reconciliation: it is only reversed. An outflow never is. */
  reconciled: boolean;
  /** A reversal points to this entry. */
  reversed: boolean;
  /** Reconciled, not a reversal and not reversed yet. */
  reversible: boolean;
  /** Set on a reversal: why it was made. */
  reversal: { reason: string } | null;
  /** Set on a transfer that came in: the meeting it came from, as «quincena del 15 de diciembre». */
  fortnight?: string;
};

export type FundLedger = {
  /** The most recent first, each with its running balance. */
  rows: FundLedgerRow[];
  balance: Cents;
  /** The fund is below zero: the screen warns, never blocks. */
  negative: boolean;
};

/** A set-aside fund: every one but the General and the retired ones. It has its own ledger and its outflows. */
export function isSetAside(fund: Pick<Fund, 'kind'>): boolean {
  return fund.kind === 'REGULAR' || fund.kind === 'TITHE_OF_TITHES';
}

/** The rules every outflow shares: a real date, a concept and an amount above zero, in whole pesos. */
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

/** Why money cannot go out of this fund as an outflow, or null if it can. */
function fundError(fund: Fund | undefined): string | null {
  if (!fund) return 'El fondo no existe.';
  if (fund.kind === 'GENERAL') return `El fondo ${fund.name} no tiene salidas: lo que sale de él es un gasto del libro.`;
  if (!isSetAside(fund)) return `El fondo ${fund.name} no tiene salidas.`;
  return null;
}

/** A deactivated fund has nothing: no outflow changes until it is reactivated (issue 172). */
function inactiveError(fund: Fund, what: string): string | null {
  return fund.active ? null : `El fondo «${fund.name}» está desactivado: reactívelo para ${what}.`;
}

/**
 * Checks a new outflow (issue 170): out of an active set-aside fund, with a
 * real date, a concept and an amount above zero. A fund left below zero is no
 * reason to refuse it: `outflowWarnings` says so.
 */
export function planOutflow(fund: Fund | undefined, input: OutflowInput): { ok: true; outflow: PlannedOutflow } | Rejection {
  const error = fundError(fund);
  if (error || !fund) return { ok: false, errors: [error ?? 'El fondo no existe.'] };
  const inactive = inactiveError(fund, 'registrar salidas');
  if (inactive) return { ok: false, errors: [inactive] };
  return checkOutflow(fund, input);
}

/**
 * Checks the correction of an outflow: the rules of a new one, in the same
 * fund. It is corrected whenever the treasurer wants while the fund is active,
 * as no reconciliation takes it.
 */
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

/** An outflow is deleted whenever the treasurer wants, while its fund is active. */
export function planOutflowDeletion(fund: Fund | undefined): { ok: true } | Rejection {
  const error = fund ? inactiveError(fund, 'borrar sus salidas') : 'El fondo no existe.';
  return error ? { ok: false, errors: [error] } : { ok: true };
}

/** A change of the book: the entry as it is and as it would be. A new one has no `before`; a deleted one, no `after`. */
export type BookChange = { before?: PlannedEntry; after?: PlannedEntry };

/**
 * Why a change of the book is refused (issue 225), or null: no change leaves
 * money in a deactivated fund, nor takes any out. One that leaves its balance
 * as it was, such as another concept or date, goes through.
 */
export function deactivatedFundRejection(funds: readonly Fund[], { before, after }: BookChange): Rejection | null {
  const was = fundBalances(before ? [before] : []);
  const would = fundBalances(after ? [after] : []);
  const errors = funds
    .filter((fund) => !fund.active && (was.get(fund.id) ?? 0n) !== (would.get(fund.id) ?? 0n))
    .map((fund) => `El fondo «${fund.name}» está desactivado. Reactívelo para cambiar este movimiento.`);
  return errors.length > 0 ? { ok: false, errors } : null;
}

const pesosText = (amount: Cents) => groupPesos((amount / 100n).toString());

/** The form values of a saved outflow, to correct it. */
export function outflowInput(outflow: Pick<Outflow, 'date' | 'concept' | 'amount'>): OutflowInput {
  return { date: outflow.date, concept: outflow.concept, amount: pesosText(outflow.amount) };
}

/** «Repetir»: the same outflow dated today, its amount ready to be changed before saving. */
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

/**
 * The ledger of a set-aside fund (issue 170): what came in (the transfers of
 * the closings, with their fortnight, its opening balances and any old income)
 * and what went out (its outflows, and the old expenses and transfers of the
 * book, with their reversals). The balance is the one of the book less the
 * outflows. A transfer between accounts does not move the fund's money, so
 * it is not a line of it.
 */
export function fundLedger(
  fund: Pick<Fund, 'id'>,
  entries: readonly Entry[],
  outflows: readonly Outflow[],
  reconciliations: readonly ReconciliationName[] = [],
  openings: readonly Outflow[] = [],
): FundLedger {
  const fortnights = new Map(reconciliations.filter((item) => !item.opening).map((item) => [item.id, fortnightName(item.fortnight)]));
  const reversed = new Set(entries.map((entry) => entry.reversesId).filter(Boolean));
  const movements: Movement[] = [];

  for (const entry of entries) {
    const net = fundBalances([entry]).get(fund.id) ?? 0n;
    if (net === 0n) continue;
    const reconciled = Boolean(entry.reconciliationId);
    const isReversal = entry.type === 'REVERSAL';
    // A transfer that came in says from which meeting.
    const fortnight = entry.type === 'FUND_TRANSFER' && entry.toFundId === fund.id && entry.reconciliationId && fortnights.get(entry.reconciliationId);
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
        concept: fortnight ? `${entry.concept} · ${fortnight}` : entry.concept,
        ...(fortnight ? { fortnight } : {}),
        amount: entry.amount,
        in: net > 0n ? net : null,
        out: net < 0n ? -net : null,
        reconciled,
        reversed: reversed.has(entry.id),
        reversible: reconciled && !isReversal && !reversed.has(entry.id),
        reversal: isReversal ? { reason: entry.reversalReason ?? '' } : null,
      },
    });
  }

  // What the fund already had on paper when it was created (issue 172): outside the book, as the outflows.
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

/** What each set-aside fund has paid out in outflows. */
export function outflowTotals(outflows: readonly Outflow[]): Map<string, Cents> {
  const totals = new Map<string, Cents>();
  for (const outflow of outflows) totals.set(outflow.fundId, (totals.get(outflow.fundId) ?? 0n) + outflow.amount);
  return totals;
}

/**
 * The warning of an outflow that leaves its fund below zero (issue 170): it
 * informs the treasurer and never refuses it. `outflows` are the others of
 * the church: without the one being corrected.
 */
export function outflowWarnings(
  book: { fund: Fund; entries: readonly Entry[]; outflows: readonly Outflow[]; openings?: readonly Outflow[] },
  outflow: PlannedOutflow,
): Warning[] {
  const after = fundLedger(book.fund, book.entries, book.outflows, [], book.openings).balance - outflow.amount;
  if (after >= 0n) return [];
  return [{ code: 'FUND_NEGATIVE', message: `Esta salida deja el fondo «${book.fund.name}» en ${formatPesos(after)}.` }];
}

/** A card of the screen Fondos: a set-aside fund, what it holds and its last movement. */
export type FundCard = { id: string; name: string; kind: Fund['kind']; balance: Cents; last: string };

/** A deactivated fund, folded at the end of the screen. `deactivatedOn` is YYYY-MM-DD, if the log says. */
export type InactiveFund = { id: string; name: string; balance: Cents; deactivatedOn: string | null };

export type FundsOverview = { funds: FundCard[]; inactive: InactiveFund[]; total: Cents };

/** The last movement of a fund, as its card says it. */
export function lastMovementText(row: FundLedgerRow | undefined): string {
  if (!row) return 'Sin movimientos todavía';
  const moved = row.in !== null ? `Entró ${formatPesos(row.in)}` : `Salió ${formatPesos(row.out ?? 0n)}`;
  return row.fortnight ? `${moved} · ${row.fortnight}` : `${moved} · ${row.concept} · ${dayLabel(row.date)}`;
}

/**
 * The screen Fondos (issue 172): each active set-aside fund with its balance,
 * the Diezmo de diezmos first and the rest by name, what they hold together,
 * and the deactivated ones apart.
 */
export function fundsOverview(book: {
  funds: readonly Fund[];
  entries: readonly Entry[];
  outflows: readonly Outflow[];
  /** The opening balances the funds were created with. */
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
