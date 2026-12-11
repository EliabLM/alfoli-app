import { randomUUID } from 'node:crypto';
import {
  fundLedger,
  isSetAside,
  outflowWarnings,
  planOutflow,
  planOutflowDeletion,
  planOutflowEdit,
  type FundLedger,
  type Outflow,
  type OutflowInput,
  type PlannedOutflow,
} from '@/domain/fund-ledger';
import type { Fund } from '@/domain/funds';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import type { Warning } from '@/domain/warnings';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orThrow, TreasuryError } from './context';
import { loadFunds, lockFund } from './funds';
import { loadEntries } from './ledger';

// ---------------------------------------------------------------------------
// The ledger of each set-aside fund and its outflows (Salidas), issue 170 of
// spec 168 (ADR 0004). An outflow lives outside the book: no account and no
// reconciliation, so it is corrected and deleted whenever the treasurer wants
// while its fund is active, and the audit log keeps the before and the after.
// ---------------------------------------------------------------------------

export type FundLedgerView = FundLedger & { fund: Fund };

const OUTFLOW_FIELDS = { id: true, fundId: true, date: true, concept: true, amount: true, recordedAt: true } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A DATE column comes back as midnight UTC of that day. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const dateColumn = (date: string) => new Date(`${date}T00:00:00Z`);

type OutflowRow = { id: string; fundId: string; date: Date; concept: string; amount: { toFixed(digits: number): string }; recordedAt: Date };

function toOutflow(row: OutflowRow): Outflow {
  return { ...row, date: dateOnly(row.date), amount: centsFromDecimal(row.amount.toFixed(2)) };
}

/** Every outflow of the user's church. */
export async function loadOutflows(tx: Tx): Promise<Outflow[]> {
  return (await tx.fundEntry.findMany({ where: { type: 'OUTFLOW' }, select: OUTFLOW_FIELDS })).map(toOutflow);
}

/** The opening balances the funds of the user's church were created with (issue 172). */
export async function loadOpenings(tx: Tx): Promise<Outflow[]> {
  return (await tx.fundEntry.findMany({ where: { type: 'OPENING_BALANCE' }, select: OUTFLOW_FIELDS })).map(toOutflow);
}

/** What the audit log keeps of an outflow: the fund by id and the amount as the database writes it. */
function outflowSnapshot({ fundId, date, concept, amount }: PlannedOutflow) {
  return { type: 'OUTFLOW', fundId, date, concept, amount: decimalFromCents(amount) };
}

/** The outflow to correct or delete; one of another church is not visible, so it does not exist. */
async function findOutflow(tx: Tx, outflowId: string): Promise<Outflow> {
  const row = UUID.test(outflowId)
    ? await tx.fundEntry.findFirst({ where: { id: outflowId, type: 'OUTFLOW' }, select: OUTFLOW_FIELDS })
    : null;
  if (!row) throw new TreasuryError(['La salida no existe.']);
  return toOutflow(row);
}

/** The fund of an outflow about to change, locked: it is not deactivated meanwhile. */
async function lockedFund(tx: Tx, fundId: string): Promise<Fund | undefined> {
  await lockFund(tx, fundId);
  return (await loadFunds(tx)).find((candidate) => candidate.id === fundId);
}

/** The reconciliations of the church, to name the fortnight each transfer came from. */
export async function loadReconciliationNames(tx: Tx) {
  const rows = await tx.reconciliation.findMany({ select: { id: true, fortnight: true, opening: true } });
  return rows.map(({ id, fortnight, opening }) => ({ id, fortnight: dateOnly(fortnight), opening }));
}

/**
 * The ledger of a set-aside fund of the user's church: what came in, what went
 * out and its balance. Null for the General, a retired fund or one that is not
 * there (one of another church is not visible). Treasurer and pastors read it.
 */
export function getFundLedger(db: Db, userId: string, fundId: string): Promise<FundLedgerView | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    if (!UUID.test(fundId)) return null;
    const fund = (await loadFunds(tx)).find((candidate) => candidate.id === fundId);
    if (!fund || !isSetAside(fund)) return null;
    const book = fundLedger(
      fund,
      await loadEntries(tx),
      await loadOutflows(tx),
      await loadReconciliationNames(tx),
      await loadOpenings(tx),
    );
    return { ...book, fund };
  });
}

/** The warnings of an outflow about to be saved: `outflows` without the one being corrected. */
async function warningsFor(tx: Tx, fund: Fund, outflow: PlannedOutflow, withoutId?: string): Promise<Warning[]> {
  const outflows = (await loadOutflows(tx)).filter((other) => other.id !== withoutId);
  return outflowWarnings({ fund, entries: await loadEntries(tx), outflows, openings: await loadOpenings(tx) }, outflow);
}

/**
 * Records an outflow of a set-aside fund (issue 170). It comes back with the
 * warning of a fund left below zero, which never refuses it.
 */
export function recordOutflow(db: Db, userId: string, fundId: string, input: OutflowInput): Promise<Outflow & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const fund = await lockedFund(tx, fundId);
    const { outflow } = orThrow(planOutflow(fund, input));
    const warnings = await warningsFor(tx, fund!, outflow);
    const row = await tx.fundEntry.create({
      data: {
        id: randomUUID(),
        churchId,
        fundId: outflow.fundId,
        type: 'OUTFLOW',
        date: dateColumn(outflow.date),
        concept: outflow.concept,
        amount: decimalFromCents(outflow.amount),
        recordedBy: userId,
      },
      select: OUTFLOW_FIELDS,
    });
    await log({ action: 'outflow.created', entity: 'Outflow', entityId: row.id, after: outflowSnapshot(outflow) });
    return { ...toOutflow(row), warnings };
  });
}

/** Corrects an outflow of an active fund: the log keeps how it was and how it is now. */
export function editOutflow(db: Db, userId: string, outflowId: string, input: OutflowInput): Promise<Outflow & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const current = await findOutflow(tx, outflowId);
    const fund = await lockedFund(tx, current.fundId);
    const { outflow } = orThrow(planOutflowEdit(fund, current, input));
    const warnings = await warningsFor(tx, fund!, outflow, current.id);
    const row = await tx.fundEntry.update({
      where: { id: current.id },
      data: { date: dateColumn(outflow.date), concept: outflow.concept, amount: decimalFromCents(outflow.amount) },
      select: OUTFLOW_FIELDS,
    });
    await log({ action: 'outflow.updated', entity: 'Outflow', entityId: current.id, before: outflowSnapshot(current), after: outflowSnapshot(outflow) });
    return { ...toOutflow(row), warnings };
  });
}

/** Deletes an outflow of an active fund: the log keeps what it was. */
export function deleteOutflow(db: Db, userId: string, outflowId: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const current = await findOutflow(tx, outflowId);
    orThrow(planOutflowDeletion(await lockedFund(tx, current.fundId)));
    await tx.fundEntry.delete({ where: { id: current.id } });
    await log({ action: 'outflow.deleted', entity: 'Outflow', entityId: current.id, before: outflowSnapshot(current) });
  });
}
