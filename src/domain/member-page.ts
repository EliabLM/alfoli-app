import type { MemberFilters } from './member-filters';
import type { Member } from './members';
import type { Page, PageRequest } from './pagination';

export type MemberPageRequest = PageRequest & { filters?: MemberFilters; showing?: string };

export type MemberCounts = { all: number; active: number; inactive: number };

export type MemberPage = { page: Page<Member>; counts: MemberCounts; memberCount: number };

export function memberPage(_members: readonly Member[], _request: MemberPageRequest = {}): MemberPage {
  return { page: { rows: [], total: 0, nextCursor: null }, counts: { all: 0, active: 0, inactive: 0 }, memberCount: 0 };
}
