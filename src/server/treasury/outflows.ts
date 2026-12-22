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
import { fundLedgerPage, type FundLedgerPage, type FundLedgerPageRequest } from '@/domain/fund-ledger-page';
import type { Fund } from '@/domain/funds';
import { fundLedgerCopy, type FundLedgerCopy } from '@/domain/saved-copy';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import type { Warning } from '@/domain/warnings';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orThrow, TreasuryError, type Recorded } from './context';
import { loadFunds, lockFund } from './funds';
import { loadEntries } from './ledger';
import { claimSubmission, savedBefore, type Submitted } from './submissions';

export type FundLedgerView = FundLedger & { fund: Fund };

const OUTFLOW_FIELDS = { id: true, fundId: true, date: true, concept: true, amount: true, recordedAt: true } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const dateColumn = (date: string) => new Date(`${date}T00:00:00Z`);

type OutflowRow = { id: string; fundId: string; date: Date; concept: string; amount: { toFixed(digits: number): string }; recordedAt: Date };

function toOutflow(row: OutflowRow): Outflow {
  return { ...row, date: dateOnly(row.date), amount: centsFromDecimal(row.amount.toFixed(2)) };
}

export async function loadOutflows(tx: Tx): Promise<Outflow[]> {
  return (await tx.fundEntry.findMany({ where: { type: 'OUTFLOW' }, select: OUTFLOW_FIELDS })).map(toOutflow);
}

export async function loadOpenings(tx: Tx): Promise<Outflow[]> {
  return (await tx.fundEntry.findMany({ where: { type: 'OPENING_BALANCE' }, select: OUTFLOW_FIELDS })).map(toOutflow);
}

function outflowSnapshot({ fundId, date, concept, amount }: PlannedOutflow) {
  return { type: 'OUTFLOW', fundId, date, concept, amount: decimalFromCents(amount) };
}

async function findOutflow(tx: Tx, outflowId: string): Promise<Outflow> {
  const row = UUID.test(outflowId)
    ? await tx.fundEntry.findFirst({ where: { id: outflowId, type: 'OUTFLOW' }, select: OUTFLOW_FIELDS })
    : null;
  if (!row) throw new TreasuryError(['La salida no existe.']);
  return toOutflow(row);
}

async function lockedFund(tx: Tx, fundId: string): Promise<Fund | undefined> {
  await lockFund(tx, fundId);
  return (await loadFunds(tx)).find((candidate) => candidate.id === fundId);
}

export function loadReconciliationNames(tx: Tx) {
  return tx.reconciliation.findMany({ select: { id: true, title: true, opening: true } });
}

export async function loadFundBook(tx: Tx, fundId: string) {
  if (!UUID.test(fundId)) return null;
  const fund = (await loadFunds(tx)).find((candidate) => candidate.id === fundId);
  if (!fund || !isSetAside(fund)) return null;
  const entries = await loadEntries(tx);
  const outflows = await loadOutflows(tx);
  const openings = await loadOpenings(tx);
  const book = fundLedger(fund, entries, outflows, await loadReconciliationNames(tx), openings);
  return { fund, book, sources: [...entries, ...outflows, ...openings] };
}

export function getFundLedger(db: Db, userId: string, fundId: string): Promise<FundLedgerView | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const loaded = await loadFundBook(tx, fundId);
    return loaded && { ...loaded.book, fund: loaded.fund };
  });
}

export type FundBookPage = FundLedgerPage & { fund: Fund; revision: number; copy?: FundLedgerCopy };

export function getFundLedgerPage(
  db: Db,
  userId: string,
  fundId: string,
  request: FundLedgerPageRequest & { copy?: boolean } = {},
): Promise<FundBookPage | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const loaded = await loadFundBook(tx, fundId);
    return (
      loaded && {
        ...fundLedgerPage(loaded.book, loaded.sources, request),
        fund: loaded.fund,
        revision,
        ...(request.copy && { copy: fundLedgerCopy(loaded.book, loaded.sources, revision) }),
      }
    );
  });
}

async function warningsFor(tx: Tx, fund: Fund, outflow: PlannedOutflow, withoutId?: string): Promise<Warning[]> {
  const outflows = (await loadOutflows(tx)).filter((other) => other.id !== withoutId);
  return outflowWarnings({ fund, entries: await loadEntries(tx), outflows, openings: await loadOpenings(tx) }, outflow);
}

export function recordOutflow(
  db: Db,
  userId: string,
  fundId: string,
  input: OutflowInput & Submitted,
  recorded: Recorded = {},
): Promise<Outflow & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, churchId, log } = context;
    const sent = { ...input, fundId };
    const claim = await claimSubmission(context, 'outflow', sent);
    if (claim.repeated) {
      const saved = savedBefore(claim, (await loadOutflows(tx)).find((outflow) => outflow.id === claim.entryId));
      const savedFund = (await loadFunds(tx)).find((candidate) => candidate.id === saved.fundId)!;
      return { ...saved, warnings: await warningsFor(tx, savedFund, saved, saved.id) };
    }
    const fund = await lockedFund(tx, fundId);
    const { outflow } = orThrow(planOutflow(fund, input));
    const warnings = await warningsFor(tx, fund!, outflow);
    const row = await tx.fundEntry.create({
      data: {
        id: claim.entryId,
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
  }, recorded);
}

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

export function deleteOutflow(db: Db, userId: string, outflowId: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const current = await findOutflow(tx, outflowId);
    orThrow(planOutflowDeletion(await lockedFund(tx, current.fundId)));
    await tx.fundEntry.delete({ where: { id: current.id } });
    await log({ action: 'outflow.deleted', entity: 'Outflow', entityId: current.id, before: outflowSnapshot(current) });
  });
}
