import type { MemberSummary } from '@/server/treasury';
import type { MemberBook } from './items';

export const summary = (name: string, over: Partial<MemberSummary> = {}): MemberSummary => ({
  id: name,
  name,
  type: 'PERSON',
  active: true,
  claimSince: null,
  titheCount: 0,
  lastTitheOn: null,
  total: 0n,
  ...over,
});

export function bookOf(
  rows: MemberSummary[],
  { total = rows.length, nextCursor = null, query = '', ...over }: Partial<MemberBook> & { total?: number; nextCursor?: string | null } = {},
): MemberBook {
  const active = rows.filter((member) => member.active).length;
  return {
    page: { rows, total, nextCursor },
    query,
    revision: 1,
    counts: { all: rows.length, active, inactive: rows.length - active },
    memberCount: total,
    ...over,
  };
}
