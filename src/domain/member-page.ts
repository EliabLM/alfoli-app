import type { MemberFilters } from './member-filters';
import { compareBySearch, searchMembers, type Member } from './members';
import { pageOf, type Page, type PageRequest } from './pagination';

export type MemberPageRequest = PageRequest & { filters?: MemberFilters; showing?: string };

export type MemberCounts = { all: number; active: number; inactive: number };

export type MemberPage = { page: Page<Member>; counts: MemberCounts; memberCount: number };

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

export function memberSelection(members: readonly Member[], filters: MemberFilters = {}): Member[] {
  void members;
  void filters;
  return [];
}

export function memberPage(
  members: readonly Member[],
  { filters = {}, after, size = 0, showing }: MemberPageRequest = {},
): MemberPage {
  const { search = '', status } = filters;
  const found = searchMembers(members, search);
  const active = found.filter((member) => member.active).length;
  const shown = status ? found.filter((member) => member.active === (status === 'ACTIVE')) : found;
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
