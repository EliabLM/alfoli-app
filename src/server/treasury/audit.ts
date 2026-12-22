import { describeAction, describeChanges, flagLabel, describeReversal, openingSnapshot, type ActionLabel, type AuditSnapshot, type Change } from '@/domain/audit';
import { entitiesOf, offeredAuditFilters, type AuditFilters } from '@/domain/audit-filters';
import { legalTextTitle } from '@/domain/legal-texts';
import { instantRange } from '@/domain/date-filters';
import { pageFrom, pageSize, type Page, type PageRequest } from '@/domain/pagination';
import { balancesDate } from '@/domain/reconciliation';
import type { MembershipRole, Prisma } from '@/generated/prisma/client';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { inChurchOf } from './context';

export type AuditRow = {
  id: string;
  seq: string;
  at: Date;
  who: { name: string; role: MembershipRole | null };
  action: string;
  entity: string;
  label: ActionLabel;
  what: string;
  changes: Change[];
  reversal: Change[] | null;
  deviceAt: Date | null;
};

export type AuditPage = Page<AuditRow> & { revision: number; filters: AuditFilters; people: { id: string; name: string }[] };

export type AuditPageRequest = PageRequest & { filters?: AuditFilters };

const GONE = 'Ya no existe';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFERENCES = ['fundId', 'toFundId', 'accountId', 'toAccountId', 'memberId', 'ministryId', 'lineItemId'] as const;

type Log = Awaited<ReturnType<typeof loadLogs>>[number];

const loadLogs = (tx: Tx, where: Prisma.AuditLogWhereInput, take: number) =>
  tx.auditLog.findMany({ where, orderBy: { seq: 'desc' }, take });

const snapshot = (value: unknown): AuditSnapshot =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

async function toRows(tx: Tx, logs: Log[]): Promise<AuditRow[]> {
  const ids = new Set<string>();
  for (const log of logs) {
    ids.add(log.entityId);
    for (const side of [snapshot(log.before), snapshot(log.after)]) {
      for (const key of REFERENCES) if (typeof side?.[key] === 'string') ids.add(side[key] as string);
      for (const part of Array.isArray(side?.parts) ? side.parts : []) {
        if (typeof part?.accountId === 'string') ids.add(part.accountId);
      }
    }
  }
  const where = { id: { in: [...ids] } };
  const [funds, members, ministries, lineItems, invitations, memberships, reconciliations, churches, accounts] = await Promise.all([
    tx.fund.findMany({ where, select: { id: true, name: true } }),
    tx.member.findMany({ where, select: { id: true, name: true } }),
    tx.ministry.findMany({ where, select: { id: true, name: true } }),
    tx.lineItem.findMany({ where, select: { id: true, name: true } }),
    tx.invitation.findMany({ where, select: { id: true, email: true } }),
    tx.membership.findMany({ where, select: { id: true, user: { select: { name: true } } } }),
    tx.reconciliation.findMany({ where, select: { id: true, title: true, opening: true } }),
    tx.church.findMany({ where, select: { id: true, name: true } }),
    tx.moneyAccount.findMany({ where, select: { id: true, name: true } }),
  ]);
  const names: Record<string, string> = {};
  for (const item of [...funds, ...members, ...ministries, ...lineItems, ...churches, ...accounts]) names[item.id] = item.name;
  for (const item of invitations) names[item.id] = item.email;
  for (const item of memberships) names[item.id] = item.user.name;
  for (const item of reconciliations) names[item.id] = item.title;
  Object.assign(names, await deletedTitles(tx, logs.filter((log) => log.entity === 'Reconciliation' && !names[log.entityId]).map((log) => log.entityId)));

  const openingIds = new Set(reconciliations.filter((item) => item.opening).map((item) => item.id));
  const balances = openingIds.size
    ? await tx.entry.findMany({ where: { type: 'OPENING_BALANCE' }, select: { type: true, date: true } })
    : [];
  const loadedOn = balancesDate(balances.map(({ type, date }) => ({ type, date: date.toISOString().slice(0, 10) })));

  const userIds = [...new Set(logs.map((log) => log.userId))];
  const [people, roles] = await Promise.all([
    tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    tx.membership.findMany({ where: { userId: { in: userIds } }, select: { userId: true, role: true } }),
  ]);
  const personName = new Map(people.map((person) => [person.id, person.name]));
  const personRole = new Map(roles.map((membership) => [membership.userId, membership.role]));

  return logs.map((log) => {
    const [before, after] = [snapshot(log.before), snapshot(log.after)];
    const subject = snapshot(log.after) ?? before;
    let what = names[log.entityId] ?? (typeof subject?.name === 'string' ? subject.name : GONE);
    if (log.entity === 'Outflow' && typeof subject?.concept === 'string') what = subject.concept;
    if (log.entity === 'Entry' && typeof subject?.concept === 'string') {
      const member = typeof subject.memberId === 'string' ? names[subject.memberId] : undefined;
      what = member ? `${subject.concept} · ${member}` : subject.concept;
    }
    if (log.entity === 'PrivacyAcceptance') {
      what = `Versión ${String(subject?.noticeVersion ?? '')}`;
      if (typeof subject?.textType === 'string') what = `${legalTextTitle(subject.textType)} · versión ${String(subject.textVersion ?? '')}`;
    }
    if (log.entity === 'ChurchFeatureFlag') what = flagLabel(String(subject?.flag ?? ''));
    if (log.entity === 'User') what = personName.get(log.entityId) ?? GONE;
    return {
      id: log.id,
      seq: log.seq.toString(),
      at: log.createdAt,
      who: { name: personName.get(log.userId) ?? GONE, role: personRole.get(log.userId) ?? null },
      action: log.action,
      entity: log.entity,
      label: describeAction({ action: log.action, before, after }),
      what,
      changes: openingIds.has(log.entityId)
        ? describeChanges(openingSnapshot(before, loadedOn), openingSnapshot(after, loadedOn), names, log.entity)
        : describeChanges(before, after, names, log.entity),
      reversal: log.action === 'entry.reversed' ? describeReversal(after) : null,
      deviceAt: log.deviceAt,
    };
  });
}

async function deletedTitles(tx: Tx, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const deletions = await tx.auditLog.findMany({
    where: { action: 'reconciliation.deleted', entityId: { in: [...new Set(ids)] } },
    select: { entityId: true, before: true },
  });
  return Object.fromEntries(
    deletions.flatMap(({ entityId, before }) => {
      const title = snapshot(before)?.title;
      return typeof title === 'string' ? [[entityId, title]] : [];
    }),
  );
}

const EXPORT_BATCH = 500;

export async function* auditRowsNewestFirst(tx: Tx, batch = EXPORT_BATCH): AsyncGenerator<AuditRow> {
  let before: bigint | undefined;
  for (;;) {
    const logs = await loadLogs(tx, before === undefined ? {} : { seq: { lt: before } }, batch);
    if (logs.length === 0) return;
    yield* await toRows(tx, logs);
    if (logs.length < batch) return;
    before = logs[logs.length - 1].seq;
  }
}

const auditWhere = ({ userId, topics, ...range }: AuditFilters): Prisma.AuditLogWhereInput => ({
  ...(userId && { userId }),
  ...(topics && { entity: { in: entitiesOf(topics) } }),
  createdAt: instantRange(range),
});

async function teamOf(tx: Tx): Promise<AuditPage['people']> {
  const team = await tx.membership.findMany({ select: { user: { select: { id: true, name: true } } } });
  return team.map(({ user }) => user).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function listAuditLog(db: Db, userId: string, { filters: wanted = {}, after, size }: AuditPageRequest = {}): Promise<AuditPage> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const people = await teamOf(tx);
    const filters = offeredAuditFilters(wanted, people);
    const where = auditWhere(filters);
    const total = await tx.auditLog.count({ where });
    const older = after && /^\d+$/.test(after) ? { seq: { lt: BigInt(after) } } : {};
    const logs = await loadLogs(tx, { ...where, ...older }, pageSize(size) + 1);
    const page = pageFrom(logs, total, (log) => log.seq.toString(), size);
    return { ...page, rows: await toRows(tx, page.rows), revision, filters, people };
  });
}

export function getAuditEntry(db: Db, userId: string, id: string): Promise<AuditRow | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    if (!UUID.test(id)) return null;
    const logs = await loadLogs(tx, { id }, 1);
    return logs.length ? (await toRows(tx, logs))[0] : null;
  });
}
