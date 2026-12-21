import type { MemberFilters } from './member-filters';
import { compareBySearch, searchMembers, type Member } from './members';
import { pageOf, type Page, type PageRequest, type Saved } from './pagination';

export type MemberPageRequest = PageRequest & { filters?: MemberFilters; showing?: string };

export type MemberCounts = { all: number; active: number; inactive: number };

export type MemberPage = { page: Page<Member>; saved?: Saved<Member>; counts: MemberCounts; memberCount: number };

const memberPosition = ({ name, id }: Member): string => JSON.stringify([name, id]);

function readPosition(position: string): { name: string; id: string } | null {
  try {
    const value: unknown = JSON.parse(position);
    if (!Array.isArray(value)) return null;
    const [name, id] = value;
    return typeof name === 'string' && typeof id === 'string' ? { name, id } : null;
  } catch {
    return null;
  }
}

function searched(members: readonly Member[], { search = '', status }: MemberFilters) {
  const found = searchMembers(members, search);
  return { found, shown: status ? found.filter((member) => member.active === (status === 'ACTIVE')) : found };
}

export function memberSelection(members: readonly Member[], filters: MemberFilters = {}): Member[] {
  return searched(members, filters).shown;
}

export function memberPage(
  members: readonly Member[],
  { filters = {}, after, size = 0, showing }: MemberPageRequest = {},
): MemberPage {
  const { search = '' } = filters;
  const { found, shown } = searched(members, filters);
  const active = found.filter((member) => member.active).length;
  const downToSaved = showing ? shown.findIndex((member) => member.id === showing) + 1 : 0;
  const compare = compareBySearch(search);
  const cursor = after ? readPosition(after) : null;

  return {
    page: pageOf(
      shown,
      memberPosition,
      { after: cursor ? after : undefined, size: Math.max(size, downToSaved) },
      (member) => compare(member, cursor!) > 0,
    ),
    counts: { all: found.length, active, inactive: found.length - active },
    memberCount: members.length,
  };
}
