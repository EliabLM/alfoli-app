import { randomUUID } from 'node:crypto';
import type { MoneyAccount } from '@/domain/accounts';
import type { CatalogItem } from '@/domain/catalog';
import {
  availableMoney,
  distributionLineSnapshot,
  distributionTemplate,
  isLineId,
  planDistribution,
  type AvailableMoney,
  type DistributionLine,
  type DistributionLineInput,
} from '@/domain/distribution';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import type { LineItem } from '@/domain/line-items';
import { centsFromDecimal, decimalFromCents, type Cents } from '@/domain/money';
import type { Reconciliation } from '@/domain/reconciliation';
import { titheProposal } from '@/domain/tithe-of-tithes';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts } from './accounts';
import { loadEntryCatalogs } from './catalogs';
import { asTreasurer, orThrow, type WriteContext } from './context';
import { lockReconciliation } from './reconciliations';

// ---------------------------------------------------------------------------
// The distribution (Reparto) of the open reconciliation (spec 156, issue 164):
// kept with it while it is open, so the meeting can go on with it later. Until
// the treasurer saves it, it is the template: the last closed one, or every
// active line item in zero. Nothing goes to the book until it closes: then
// each part with money becomes an expense or a transfer between funds (issue 165).
// ---------------------------------------------------------------------------

/** A line item with the name of the fund it transfers to, as the lines show it. */
export type DistributionLineItem = LineItem & { toFundName: string | null };

export type OpenDistribution = {
  /** Whether the treasurer saved it; until then the lines are the template. */
  saved: boolean;
  /** The template comes from the last closed one, not from the catalog in zero. */
  fromPrevious: boolean;
  lines: DistributionLine[];
  /** The tithes of the reconciliation, net of reversals. */
  tithes: Cents;
  /** The tithe of tithes the app proposes for its line: 10 % of them, truncated to thousands. */
  titheProposal: Cents;
  /** What the fund General holds in each account. */
  available: AvailableMoney[];
  /** Every line item of the church, in the order of the catalog: the active ones for a new line, all of them to name the lines. */
  lineItems: DistributionLineItem[];
  ministries: CatalogItem[];
  accounts: MoneyAccount[];
};

const LINE_FIELDS = {
  id: true,
  lineItemId: true,
  concept: true,
  ministryId: true,
  parts: { select: { accountId: true, amount: true }, orderBy: { position: 'asc' } },
} as const;

/** The lines of one reconciliation, in their order. */
async function loadLines(tx: Tx, reconciliationId: string): Promise<DistributionLine[]> {
  const rows = await tx.distributionLine.findMany({ where: { reconciliationId }, select: LINE_FIELDS, orderBy: { position: 'asc' } });
  return rows.map(({ parts, ...line }) => ({
    ...line,
    parts: parts.map(({ accountId, amount }) => ({ accountId, amount: centsFromDecimal(amount.toFixed(2)) })),
  }));
}

/** The lines of the last closed reconciliation whose distribution was saved, or null if there is none. */
async function previousLines(tx: Tx): Promise<DistributionLine[] | null> {
  const last = await tx.reconciliation.findFirst({
    where: { status: 'CLOSED', distributionSaved: true },
    orderBy: [{ closedAt: 'desc' }, { openedAt: 'desc' }],
    select: { id: true },
  });
  return last ? loadLines(tx, last.id) : null;
}

async function loadCatalogs(tx: Tx) {
  const { ministries, lineItems } = await loadEntryCatalogs(tx);
  return { ministries, lineItems, accounts: await loadAccounts(tx) };
}

/**
 * The distribution of the open reconciliation, as the treasurer left it or,
 * until it is saved, its template. The opening one has none.
 */
export async function loadDistribution(
  tx: Tx,
  reconciliation: Pick<Reconciliation, 'id' | 'opening'>,
  saved: boolean,
  funds: readonly Fund[],
  entries: readonly Entry[],
): Promise<OpenDistribution | null> {
  if (reconciliation.opening) return null;
  const catalogs = await loadCatalogs(tx);
  const previous = saved ? null : await previousLines(tx);
  const { tithes, proposal } = titheProposal(entries);
  const lines = saved ? await loadLines(tx, reconciliation.id) : distributionTemplate(previous, catalogs, randomUUID, proposal);
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  return {
    saved,
    fromPrevious: !saved && previous !== null,
    lines,
    tithes,
    titheProposal: proposal,
    available: availableMoney(funds, entries, catalogs.accounts, lines),
    lineItems: catalogs.lineItems.map((item) => ({ ...item, toFundName: item.toFundId ? (fundName.get(item.toFundId) ?? null) : null })),
    ministries: catalogs.ministries,
    accounts: catalogs.accounts,
  };
}

/** How many lines of a distribution use a line item or a ministry: such an item is deactivated, never deleted. */
export const countDistributionLines = (tx: Tx, where: { lineItemId: string } | { ministryId: string }) =>
  tx.distributionLine.count({ where });

async function writeLine(tx: Tx, churchId: string, reconciliationId: string, line: DistributionLine, position: number) {
  const { id, lineItemId, concept, ministryId } = line;
  await tx.distributionLine.create({ data: { id, churchId, reconciliationId, lineItemId, concept, ministryId, position } });
  await writeParts(tx, churchId, line);
}

async function writeParts(tx: Tx, churchId: string, line: DistributionLine) {
  await tx.distributionPart.createMany({
    data: line.parts.map((part, position) => ({
      id: randomUUID(),
      churchId,
      lineId: line.id,
      accountId: part.accountId,
      amount: decimalFromCents(part.amount),
      position,
    })),
  });
}

/** The ids of `lines` that are lines of a reconciliation other than this one: a stale or alien id is refused before it collides. */
async function linesElsewhere(tx: Tx, reconciliationId: string | null, lines: readonly DistributionLineInput[]): Promise<Set<string>> {
  const ids = lines.map((line) => line.id).filter((id) => isLineId(id));
  if (!reconciliationId || !ids.length) return new Set();
  const found = await tx.distributionLine.findMany({
    where: { id: { in: ids }, reconciliationId: { not: reconciliationId } },
    select: { id: true },
  });
  return new Set(found.map((row) => row.id));
}

/**
 * Keeps the distribution of the open reconciliation as the treasurer leaves it
 * (stories 15, 18, 19 and 25): every line, in its order. Each line added,
 * changed or removed goes to the audit log (story 32); saving it as it was
 * writes and logs nothing. The lock keeps it from slipping into one that is closing.
 */
export function saveDistribution(
  db: Db,
  userId: string,
  input: { reconciliationId: string; lines: DistributionLineInput[] },
): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const stored = meeting ? await loadLines(tx, meeting.id) : [];
    const elsewhere = await linesElsewhere(tx, meeting?.id ?? null, input.lines);
    const { lines, added, changed, removed } = orThrow(planDistribution(meeting, stored, input.lines, await loadCatalogs(tx), elsewhere));
    const reconciliationId = meeting!.id;
    const row = await tx.reconciliation.findUniqueOrThrow({ where: { id: reconciliationId }, select: { distributionSaved: true } });
    const moved = lines.some((line, position) => stored.findIndex((before) => before.id === line.id) !== position);
    if (row.distributionSaved && !added.length && !changed.length && !removed.length && !moved) return;

    const gone = [...removed, ...changed.map(({ before }) => before)].map((line) => line.id);
    await tx.distributionPart.deleteMany({ where: { lineId: { in: gone } } });
    await tx.distributionLine.deleteMany({ where: { id: { in: removed.map((line) => line.id) } } });
    for (const [position, line] of lines.entries()) {
      if (added.includes(line)) {
        await writeLine(tx, churchId, reconciliationId, line, position);
        continue;
      }
      const isChanged = changed.some(({ after }) => after === line);
      if (!isChanged && stored.findIndex((before) => before.id === line.id) === position) continue;
      const { lineItemId, concept, ministryId } = line;
      await tx.distributionLine.update({ where: { id: line.id }, data: { lineItemId, concept, ministryId, position } });
      if (isChanged) await writeParts(tx, churchId, line);
    }
    if (!row.distributionSaved) await tx.reconciliation.update({ where: { id: reconciliationId }, data: { distributionSaved: true } });

    const entry = { entity: 'Reconciliation', entityId: reconciliationId };
    for (const line of added) await log({ ...entry, action: 'reconciliation.distributionLineAdded', after: distributionLineSnapshot(line) });
    for (const { before, after } of changed) {
      await log({
        ...entry,
        action: 'reconciliation.distributionLineChanged',
        before: distributionLineSnapshot(before),
        after: distributionLineSnapshot(after),
      });
    }
    for (const line of removed) await log({ ...entry, action: 'reconciliation.distributionLineRemoved', before: distributionLineSnapshot(line) });
  });
}

/** The lines of a closed reconciliation, in their order, for its minutes (issue 165). */
export const loadClosedLines = loadLines;

/**
 * The distribution the closing passes to the book (issue 165): as the
 * treasurer left it or, if they never touched it, its template, which is kept
 * then, so the next one starts from it. The opening one has none. It runs in
 * the transaction of the closing: if the closing is refused, nothing is kept.
 */
export async function distributionToClose(
  { tx, churchId, log }: WriteContext,
  reconciliation: Pick<Reconciliation, 'id' | 'opening'>,
  /** The tithe of tithes the template proposes. */
  titheProposal: Cents,
): Promise<DistributionLine[]> {
  if (reconciliation.opening) return [];
  const { id } = reconciliation;
  const row = await tx.reconciliation.findUniqueOrThrow({ where: { id }, select: { distributionSaved: true } });
  if (row.distributionSaved) return loadLines(tx, id);

  const lines = distributionTemplate(await previousLines(tx), await loadCatalogs(tx), randomUUID, titheProposal);
  for (const [position, line] of lines.entries()) await writeLine(tx, churchId, id, line, position);
  await tx.reconciliation.update({ where: { id }, data: { distributionSaved: true } });
  for (const line of lines) {
    await log({ entity: 'Reconciliation', entityId: id, action: 'reconciliation.distributionLineAdded', after: distributionLineSnapshot(line) });
  }
  return lines;
}
