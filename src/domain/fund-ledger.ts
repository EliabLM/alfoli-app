/**
 * The ledger of a set-aside fund (Libro del fondo) and the rules of its
 * outflows (Salidas), issue 170 of spec 168. Pure: no database or framework.
 * The treasury service loads the fund, the entries of the book and the
 * outflows of the church, asks these functions and saves the result.
 */

import type { Fund, Rejection } from './funds';
import type { Entry, EntryType } from './ledger';
import type { Cents } from './money';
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
  /** An outflow of the fund, or an entry of the book that moved its money. */
  source: 'OUTFLOW' | 'ENTRY';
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
};

export type FundLedger = {
  /** The most recent first, each with its running balance. */
  rows: FundLedgerRow[];
  balance: Cents;
  /** The fund is below zero: the screen warns, never blocks. */
  negative: boolean;
};

/** A set-aside fund: every one but the General and the retired ones. It has its own ledger and its outflows. */
export function isSetAside(_fund: Pick<Fund, 'kind'>): boolean {
  throw new Error('not implemented');
}

export function planOutflow(_fund: Fund | undefined, _input: OutflowInput): { ok: true; outflow: PlannedOutflow } | Rejection {
  throw new Error('not implemented');
}

export function planOutflowEdit(
  _fund: Fund | undefined,
  _current: Outflow,
  _input: OutflowInput,
): { ok: true; outflow: PlannedOutflow } | Rejection {
  throw new Error('not implemented');
}

export function outflowInput(_outflow: Pick<Outflow, 'date' | 'concept' | 'amount'>): OutflowInput {
  throw new Error('not implemented');
}

export function repeatOutflow(_outflow: Pick<Outflow, 'concept' | 'amount'>, _today: string): OutflowInput {
  throw new Error('not implemented');
}

export function fundLedger(
  _fund: Pick<Fund, 'id'>,
  _entries: readonly Entry[],
  _outflows: readonly Outflow[],
  _reconciliations: readonly ReconciliationName[] = [],
): FundLedger {
  throw new Error('not implemented');
}

export function outflowWarnings(
  _book: { fund: Fund; entries: readonly Entry[]; outflows: readonly Outflow[] },
  _outflow: PlannedOutflow,
): Warning[] {
  throw new Error('not implemented');
}
