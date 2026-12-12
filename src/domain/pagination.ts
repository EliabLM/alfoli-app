export const PAGE_SIZE = 30;

export type Page<T> = { rows: T[]; total: number; nextCursor: string | null };

export type PageRequest = { after?: string; size?: number };

export function pageOf<T>(newestFirst: readonly T[], positionOf: (row: T) => string, { after, size }: PageRequest = {}): Page<T> {
  const left = after ? newestFirst.filter((row) => positionOf(row) < after) : newestFirst;
  const rows = left.slice(0, Math.max(PAGE_SIZE, Math.trunc(size ?? 0) || 0));
  const last = rows.at(-1);
  return { rows, total: newestFirst.length, nextCursor: last && rows.length < left.length ? positionOf(last) : null };
}

export function pageSize(size?: number): number {
  void size;
  return 0;
}

export function pageFrom<T>(fetched: readonly T[], total: number, positionOf: (row: T) => string, size?: number): Page<T> {
  void fetched;
  void positionOf;
  void size;
  return { rows: [], total, nextCursor: null };
}
