import { randomUUID } from 'node:crypto';
import {
  planMemberActive,
  planMemberUpdate,
  planNewMember,
  searchMembers,
  type Member,
  type MemberChangeResult,
} from '@/domain/members';
import { memberPage, type MemberPage, type MemberPageRequest } from '@/domain/member-page';
import type { Page } from '@/domain/pagination';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orThrow, orTaken, type WriteContext } from './context';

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

export type MemberSummary = Member & { titheCount: number; lastTitheOn: string | null };

async function withTithes(tx: Tx, members: Member[]): Promise<MemberSummary[]> {
  const tithes = await tx.entry.groupBy({
    by: ['memberId'],
    where: { type: 'INCOME', memberId: { in: members.map((member) => member.id) } },
    _count: { _all: true },
    _max: { date: true },
  });
  const byMember = new Map(tithes.map((row) => [row.memberId, row]));
  return members.map((member) => {
    const row = byMember.get(member.id);
    return {
      ...member,
      titheCount: row?._count._all ?? 0,
      lastTitheOn: row?._max.date?.toISOString().slice(0, 10) ?? null,
    };
  });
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
  if (JSON.stringify(before) === JSON.stringify(after)) return before;
  const member = await orTaken(NAME_TAKEN, () =>
    tx.member.update({
      where: { id: after.id },
      data: { name: after.name, type: after.type, active: after.active },
      select: MEMBER_FIELDS,
    }),
  );
  await log({
    action: action(after),
    entity: 'Member',
    entityId: member.id,
    before: memberSnapshot(before),
    after: memberSnapshot(after),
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
