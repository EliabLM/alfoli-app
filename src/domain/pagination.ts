export const PAGE_SIZE = 30;

export type Page<T> = { rows: T[]; total: number; nextCursor: string | null };

export type PageRequest = { after?: string; size?: number };

export type Saved<T> = { row: T; position: number };

export type Further<T> = { row: T; skipped: number };

export type Placed<T> = { listed: T[]; further?: Further<T>; shown: number; apartId?: string };

export function pageSize(size?: number): number {
  return Math.max(PAGE_SIZE, Math.trunc(size ?? 0) || 0);
}

export function pageFrom<T>(fetched: readonly T[], total: number, positionOf: (row: T) => string, size?: number): Page<T> {
  const rows = fetched.slice(0, pageSize(size));
  const last = rows.at(-1);
  return { rows, total, nextCursor: last && rows.length < fetched.length ? positionOf(last) : null };
}

export function pageOf<T>(
  ordered: readonly T[],
  positionOf: (row: T) => string,
  { after, size }: PageRequest = {},
  isAfter: (row: T, after: string) => boolean = (row, cursor) => positionOf(row) < cursor,
): Page<T> {
  const left = after ? ordered.filter((row) => isAfter(row, after)) : ordered;
  return pageFrom(left, ordered.length, positionOf, size);
}

export function sizeDownTo(newestFirst: readonly { id: string }[], showing: string | undefined, size = 0): number {
  return Math.max(size, showing ? newestFirst.findIndex((row) => row.id === showing) + 1 : 0);
}

export function savedBelow<T extends { id: string }>(ordered: readonly T[], showing: string | undefined, page: Page<T>): Saved<T> | undefined {
  const position = showing ? ordered.findIndex((row) => row.id === showing) : -1;
  return position >= page.rows.length ? { row: ordered[position], position } : undefined;
}

export function placeSaved<T extends { id: string }>(rows: T[], saved?: Saved<T>): Placed<T> {
  if (!saved || rows.some((row) => row.id === saved.row.id)) return { listed: rows, shown: rows.length };
  const skipped = saved.position - rows.length;
  const apart = { shown: rows.length + 1, apartId: saved.row.id };
  return skipped > 0 ? { ...apart, listed: rows, further: { row: saved.row, skipped } } : { ...apart, listed: [...rows, saved.row] };
}
