export const PAGE_SIZE = 30;

export type Page<T> = { rows: T[]; total: number; nextCursor: string | null };

export type PageRequest = { after?: string };

export function pageOf<T>(newestFirst: readonly T[], positionOf: (row: T) => string, _request: PageRequest = {}): Page<T> {
  const rows = newestFirst.slice(0, PAGE_SIZE);
  const last = rows.at(-1);
  return { rows, total: newestFirst.length, nextCursor: last && rows.length < newestFirst.length ? positionOf(last) : null };
}
