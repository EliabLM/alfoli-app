export type QueryParams = Pick<URLSearchParams, 'get'>;

export function queryOf(_values: Record<string, string | undefined>): string {
  return '';
}

export function queryFromPage(_params: Record<string, string | string[] | undefined>): string {
  return '';
}

export function wordFrom<K extends string>(_params: QueryParams, _name: string, _words: Record<K, string>): K | undefined {
  return undefined;
}

export function offered(_items: readonly { id: string }[], _id: string | null | undefined): string | undefined {
  return undefined;
}

export function onlySet<T extends object>(filters: T): T {
  return filters;
}
