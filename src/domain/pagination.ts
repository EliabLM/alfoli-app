export const PAGE_SIZE = 30;

export type Page<T> = { rows: T[]; total: number; nextCursor: string | null };

export function pageOf<T>(newestFirst: readonly T[], positionOf: (row: T) => string): Page<T> {
  const rows = newestFirst.slice(0, PAGE_SIZE);
  const last = rows.at(-1);
  return { rows, total: newestFirst.length, nextCursor: last && rows.length < newestFirst.length ? positionOf(last) : null };
}
