import { randomUUID } from 'node:crypto';
import {
  findSameName,
  planMemberActive,
  planMemberClaim,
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
import { memberHistoryPage, type FilteredHistory, type HistoryPageRequest } from '@/domain/member-history';
import type { Page, Saved } from '@/domain/pagination';
import { localDate } from '@/domain/time';
import { flags } from '../flags';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, changedFields, inChurchOf, orThrow, orTaken, TreasuryError, type Recorded, type WriteContext } from './context';

const NAME_TAKEN = 'Ya hay un miembro con ese nombre.';

const MEMBER_FIELDS = { id: true, name: true, type: true, active: true, claimSince: true } as const;

type MemberRow = { id: string; name: string; type: Member['type']; active: boolean; claimSince: Date | null };

const toMember = ({ claimSince, ...rest }: MemberRow): Member => ({
  ...rest,
  claimSince: claimSince ? claimSince.toISOString().slice(0, 10) : null,
});

export async function loadMembers(tx: Tx): Promise<Member[]> {
  const members = (await tx.member.findMany({ select: MEMBER_FIELDS })).map(toMember);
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

const MEMBER_ENTRY_FIELDS = {
  id: true,
  type: true,
  incomeClass: true,
  memberId: true,
  date: true,
  concept: true,
  reversesId: true,
  amount: true,
  accountId: true,
  reconciliationId: true,
  recordedAt: true,
} as const;

async function loadMemberEntries(tx: Tx, memberIds: string[]) {
  const entries = await tx.entry.findMany({
    where: { type: { in: ['INCOME', 'REVERSAL'] }, memberId: { in: memberIds } },
    select: MEMBER_ENTRY_FIELDS,
  });
  return entries.map((entry) => ({
    ...entry,
    date: entry.date.toISOString().slice(0, 10),
    amount: centsFromDecimal(entry.amount.toFixed(2)),
  }));
}

export async function withTithes(tx: Tx, members: Member[]): Promise<MemberSummary[]> {
  const figures = titheFiguresByMember(await loadMemberEntries(tx, members.map((member) => member.id)));
  return members.map((member) => ({ ...member, ...(figures.get(member.id) ?? NO_TITHES) }));
}

export function listMemberSummaries(db: Db, userId: string): Promise<MemberSummary[]> {
  return inChurchOf(db, userId, async ({ tx }) => withTithes(tx, await loadMembers(tx)));
}

export type MemberSummaryPage = Omit<MemberPage, 'page' | 'saved'> & { page: Page<MemberSummary>; saved?: Saved<MemberSummary>; revision: number };

export function getMemberPage(db: Db, userId: string, request: MemberPageRequest = {}): Promise<MemberSummaryPage> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const { page, saved, ...figures } = memberPage(await loadMembers(tx), request);
    const rows = await withTithes(tx, saved ? [...page.rows, saved.row] : page.rows);
    return {
      ...figures,
      revision,
      page: { ...page, rows: rows.slice(0, page.rows.length) },
      ...(saved && { saved: { ...saved, row: rows[page.rows.length] } }),
    };
  });
}

export function createMember(db: Db, userId: string, input: { name: string; type: string }): Promise<Member> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { member: planned } = orThrow(planNewMember(await loadMembers(tx), input));
    const member = toMember(
      await orTaken(NAME_TAKEN, () => tx.member.create({ data: { id: randomUUID(), churchId, ...planned }, select: MEMBER_FIELDS })),
    );
    await log({ action: 'member.created', entity: 'Member', entityId: member.id, after: memberSnapshot(member) });
    return member;
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MEMBER_NOT_SENDABLE = 'Este miembro no se puede enviar: vuelva a crearlo.';

export function recordMember(db: Db, userId: string, input: { id: string; name: string; type: string }, recorded: Recorded = {}): Promise<Member> {
  return asTreasurer(
    db,
    userId,
    async ({ tx, churchId, log }) => {
      if (!UUID.test(input.id)) throw new TreasuryError([MEMBER_NOT_SENDABLE]);
      const members = await loadMembers(tx);
      const saved = members.find((candidate) => candidate.id === input.id);
      if (saved) return saved;
      const same = findSameName(members, input.name);
      if (same?.active) return same;
      const { member: planned } = orThrow(planNewMember(members, input));
      const member = toMember(
        await orTaken(NAME_TAKEN, () => tx.member.create({ data: { id: input.id, churchId, ...planned }, select: MEMBER_FIELDS })),
      );
      await log({ action: 'member.created', entity: 'Member', entityId: member.id, after: memberSnapshot(member) });
      return member;
    },
    recorded,
  );
}

async function saveChange(
  { tx, log }: WriteContext,
  result: MemberChangeResult,
  action: (after: Member) => string,
): Promise<Member> {
  const { before, after } = orThrow(result);
  const { data, previous } = changedFields(before, after);
  if (Object.keys(data).length === 0) return before;
  const member = toMember(
    await orTaken(NAME_TAKEN, () => tx.member.update({ where: { id: before.id }, data, select: MEMBER_FIELDS })),
  );
  await log({
    action: action(after),
    entity: 'Member',
    entityId: member.id,
    before: memberSnapshot({ ...member, ...previous }),
    after: memberSnapshot(member),
  });
  return member;
}

async function saveClaim({ tx, log }: WriteContext, result: MemberChangeResult): Promise<Member> {
  const { before, after } = orThrow(result);
  const [was, is] = [before.claimSince ?? null, after.claimSince ?? null];
  if (was === is) return before;
  const member = toMember(
    await tx.member.update({
      where: { id: before.id },
      data: { claimSince: is ? new Date(`${is}T00:00:00Z`) : null },
      select: MEMBER_FIELDS,
    }),
  );
  await log({
    action: is ? 'member.claimSet' : 'member.claimCleared',
    entity: 'Member',
    entityId: member.id,
    before: { claimSince: was },
    after: { claimSince: is },
  });
  return member;
}

export function updateMember(
  db: Db,
  userId: string,
  id: string,
  input: { name: string; type: string; claim?: boolean },
): Promise<Member> {
  return asTreasurer(db, userId, async (context) => {
    const { claim } = input;
    if (claim !== undefined) await flags.require(context.tx, context.churchId, 'member-claim');
    const updated = await saveChange(context, planMemberUpdate(await loadMembers(context.tx), id, input), () => 'member.updated');
    if (claim === undefined) return updated;
    return saveClaim(context, planMemberClaim([updated], id, claim, localDate(new Date())));
  });
}

export function setMemberActive(db: Db, userId: string, id: string, active: boolean): Promise<Member> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(context, planMemberActive(await loadMembers(context.tx), id, active), (after) =>
      after.active ? 'member.activated' : 'member.deactivated',
    ),
  );
}

export function setMemberClaim(db: Db, userId: string, id: string, claim: boolean): Promise<Member> {
  return asTreasurer(db, userId, async (context) => {
    await flags.require(context.tx, context.churchId, 'member-claim');
    return saveClaim(context, planMemberClaim(await loadMembers(context.tx), id, claim, localDate(new Date())));
  });
}

export type MemberHistoryRequest = Pick<HistoryPageRequest, 'filters' | 'after' | 'size'> & { now?: Date };

export type MemberHistoryPage = FilteredHistory & {
  member: MemberSummary;
  revision: number;
  accounts: Record<string, string>;
  fortnights: Record<string, string>;
};

export function getMemberHistory(
  db: Db,
  userId: string,
  memberId: string,
  { now = new Date(), ...request }: MemberHistoryRequest = {},
): Promise<MemberHistoryPage | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const found = (await loadMembers(tx)).find((member) => member.id === memberId);
    if (!found) return null;
    const entries = await loadMemberEntries(tx, [found.id]);
    const [accounts, reconciliations] = await Promise.all([
      tx.moneyAccount.findMany({ select: { id: true, name: true } }),
      tx.reconciliation.findMany({
        where: { id: { in: entries.flatMap(({ reconciliationId }) => (reconciliationId ? [reconciliationId] : [])) } },
        select: { id: true, fortnight: true },
      }),
    ]);
    return {
      member: { ...found, ...(titheFiguresByMember(entries).get(found.id) ?? NO_TITHES) },
      ...memberHistoryPage(found.id, entries, { ...request, currentYear: Number(localDate(now).slice(0, 4)) }),
      revision,
      accounts: Object.fromEntries(accounts.map(({ id, name }) => [id, name])),
      fortnights: Object.fromEntries(reconciliations.map(({ id, fortnight }) => [id, fortnight.toISOString().slice(0, 10)])),
    };
  });
}
