import { randomUUID } from 'node:crypto';
import {
  planMemberActive,
  planMemberUpdate,
  planNewMember,
  NO_TITHES,
  searchMembers,
  titheFiguresByMember,
  type Member,
  type MemberChangeResult,
} from '@/domain/members';
import { centsFromDecimal, type Cents } from '@/domain/money';
import { memberPage, type MemberPage, type MemberPageRequest } from '@/domain/member-page';
import type { HistoryLine, HistoryTotals } from '@/domain/member-history';
import type { Page } from '@/domain/pagination';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, changedFields, inChurchOf, orThrow, orTaken, type WriteContext } from './context';

const NAME_TAKEN = 'Ya hay un miembro con ese nombre.';

const MEMBER_FIELDS = { id: true, name: true, type: true, active: true } as const;

export async function loadMembers(tx: Tx): Promise<Member[]> {
  const members = await tx.member.findMany({ select: MEMBER_FIELDS });
  return members.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

const memberSnapshot = ({ type, active }: Member) => ({ type, active });

export function listMembers(
  db: Db,
  userId: string,
  options?: { query?: string; activeOnly?: boolean },
): Promise<Member[]> {
  return inChurchOf(db, userId, async ({ tx }) =>
    searchMembers(await loadMembers(tx), options?.query ?? '', { activeOnly: options?.activeOnly }),
  );
}

export type MemberSummary = Member & { titheCount: number; lastTitheOn: string | null; total: Cents };

async function withTithes(tx: Tx, members: Member[]): Promise<MemberSummary[]> {
  const entries = await tx.entry.findMany({
    where: { type: { in: ['INCOME', 'REVERSAL'] }, memberId: { in: members.map((member) => member.id) } },
    select: { id: true, type: true, incomeClass: true, memberId: true, date: true, reversesId: true, amount: true },
  });
  const figures = titheFiguresByMember(
    entries.map((entry) => ({
      ...entry,
      date: entry.date.toISOString().slice(0, 10),
      amount: centsFromDecimal(entry.amount.toFixed(2)),
    })),
  );
  return members.map((member) => ({ ...member, ...(figures.get(member.id) ?? NO_TITHES) }));
}

export function listMemberSummaries(db: Db, userId: string): Promise<MemberSummary[]> {
  return inChurchOf(db, userId, async ({ tx }) => withTithes(tx, await loadMembers(tx)));
}

export type MemberSummaryPage = Omit<MemberPage, 'page'> & { page: Page<MemberSummary>; revision: number };

export function getMemberPage(db: Db, userId: string, request: MemberPageRequest = {}): Promise<MemberSummaryPage> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const { page, ...figures } = memberPage(await loadMembers(tx), request);
    return { ...figures, revision, page: { ...page, rows: await withTithes(tx, page.rows) } };
  });
}

export function createMember(db: Db, userId: string, input: { name: string; type: string }): Promise<Member> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { member: planned } = orThrow(planNewMember(await loadMembers(tx), input));
    const member = await orTaken(NAME_TAKEN, () =>
      tx.member.create({ data: { id: randomUUID(), churchId, ...planned }, select: MEMBER_FIELDS }),
    );
    await log({ action: 'member.created', entity: 'Member', entityId: member.id, after: memberSnapshot(member) });
    return member;
  });
}

async function saveChange(
  { tx, log }: WriteContext,
  result: MemberChangeResult,
  action: (after: Member) => string,
): Promise<Member> {
  const { before, after } = orThrow(result);
  const { data, previous } = changedFields(before, after);
  if (Object.keys(data).length === 0) return before;
  const member = await orTaken(NAME_TAKEN, () => tx.member.update({ where: { id: before.id }, data, select: MEMBER_FIELDS }));
  await log({
    action: action(after),
    entity: 'Member',
    entityId: member.id,
    before: memberSnapshot({ ...member, ...previous }),
    after: memberSnapshot(member),
  });
  return member;
}

export function updateMember(
  db: Db,
  userId: string,
  id: string,
  input: { name: string; type: string },
): Promise<Member> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(context, planMemberUpdate(await loadMembers(context.tx), id, input), () => 'member.updated'),
  );
}

export function setMemberActive(db: Db, userId: string, id: string, active: boolean): Promise<Member> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(context, planMemberActive(await loadMembers(context.tx), id, active), (after) =>
      after.active ? 'member.activated' : 'member.deactivated',
    ),
  );
}

export type MemberHistoryPage = {
  member: MemberSummary;
  lines: HistoryLine[];
  totals: HistoryTotals;
  accounts: Record<string, string>;
  fortnights: Record<string, string>;
};

export async function getMemberHistory(_db: Db, _userId: string, _memberId: string): Promise<MemberHistoryPage | null> {
  return null;
}
