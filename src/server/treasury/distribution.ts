import { randomUUID } from 'node:crypto';
import {
  distributionLineSnapshot,
  distributionTemplate,
  distributionText,
  generalBalances,
  isLineId,
  openDistribution,
  planDistribution,
  type DistributionLine,
  type DistributionLineInput,
  type OpenDistribution,
} from '@/domain/distribution';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { centsFromDecimal, decimalFromCents, type Cents } from '@/domain/money';
import type { Reconciliation } from '@/domain/reconciliation';
import type { Overwritten } from '@/domain/unsent-meeting';
import { titheProposal } from '@/domain/tithe-of-tithes';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts } from './accounts';
import { loadEntryCatalogs } from './catalogs';
import { asTreasurer, orThrow, type Recorded, type WriteContext } from './context';
import { logOverwritten, watching } from './overwritten';
import { lockReconciliation } from './reconciliations';

export type { DistributionLineItem, OpenDistribution } from '@/domain/distribution';

const LINE_FIELDS = {
  id: true,
  lineItemId: true,
  concept: true,
  ministryId: true,
  parts: { select: { accountId: true, amount: true }, orderBy: { position: 'asc' } },
} as const;

async function loadLines(tx: Tx, reconciliationId: string): Promise<DistributionLine[]> {
  const rows = await tx.distributionLine.findMany({ where: { reconciliationId }, select: LINE_FIELDS, orderBy: { position: 'asc' } });
  return rows.map(({ parts, ...line }) => ({
    ...line,
    parts: parts.map(({ accountId, amount }) => ({ accountId, amount: centsFromDecimal(amount.toFixed(2)) })),
  }));
}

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
  const lines = saved
    ? await loadLines(tx, reconciliation.id)
    : distributionTemplate(previous, catalogs, randomUUID, titheProposal(entries).proposal);
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  return openDistribution(
    {
      saved,
      fromPrevious: !saved && previous !== null,
      lineItems: catalogs.lineItems.map((item) => ({ ...item, toFundName: item.toFundId ? (fundName.get(item.toFundId) ?? null) : null })),
      ministries: catalogs.ministries,
      accounts: catalogs.accounts,
    },
    lines,
    generalBalances(funds, entries),
    entries,
  );
}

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

async function linesElsewhere(tx: Tx, reconciliationId: string | null, lines: readonly DistributionLineInput[]): Promise<Set<string>> {
  const ids = lines.map((line) => line.id).filter((id) => isLineId(id));
  if (!reconciliationId || !ids.length) return new Set();
  const found = await tx.distributionLine.findMany({
    where: { id: { in: ids }, reconciliationId: { not: reconciliationId } },
    select: { id: true },
  });
  return new Set(found.map((row) => row.id));
}

const DISTRIBUTION_ACTIONS = ['reconciliation.distributionLineAdded', 'reconciliation.distributionLineChanged', 'reconciliation.distributionLineRemoved'];

export function saveDistribution(
  db: Db,
  userId: string,
  input: { reconciliationId: string; lines: DistributionLineInput[] },
  { deviceAt, copyAt }: Recorded = {},
): Promise<Overwritten | null> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const stored = meeting ? await loadLines(tx, meeting.id) : [];
    const elsewhere = await linesElsewhere(tx, meeting?.id ?? null, input.lines);
    const { lines, added, changed, removed } = orThrow(planDistribution(meeting, stored, input.lines, await loadCatalogs(tx), elsewhere));
    const reconciliationId = meeting!.id;
    const row = await tx.reconciliation.findUniqueOrThrow({ where: { id: reconciliationId }, select: { distributionSaved: true } });
    const moved = lines.some((line, position) => stored.findIndex((before) => before.id === line.id) !== position);
    if (row.distributionSaved && !added.length && !changed.length && !removed.length && !moved) return null;

    const overwritten = await watching(tx, copyAt, {
      reconciliationId,
      part: 'DISTRIBUTION',
      actions: DISTRIBUTION_ACTIONS,
      before: distributionText(stored),
      after: distributionText(lines),
    });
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
    await logOverwritten(log, reconciliationId, overwritten);
    return overwritten;
  }, { deviceAt });
}

export const loadClosedLines = loadLines;

export async function distributionToClose(
  { tx, churchId, log }: WriteContext,
  reconciliation: Pick<Reconciliation, 'id' | 'opening'>,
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
