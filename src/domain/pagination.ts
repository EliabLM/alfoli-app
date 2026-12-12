export const PAGE_SIZE = 30;

export type Page<T> = { rows: T[]; total: number; nextCursor: string | null };

export function pageOf<T>(_rows: readonly T[], _positionOf: (row: T) => string): Page<T> {
  return { rows: [], total: 0, nextCursor: null };
}
