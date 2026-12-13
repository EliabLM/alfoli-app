export type QueryParams = Pick<URLSearchParams, 'get'>;

export function onlySet<T extends object>(filters: T): T {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as T;
}

export function queryOf(values: Record<string, string | undefined>): string {
  return new URLSearchParams(onlySet(values) as Record<string, string>).toString();
}

export function queryFromPage(params: Record<string, string | string[] | undefined>): string {
  return queryOf(Object.fromEntries(Object.entries(params).map(([name, value]) => [name, Array.isArray(value) ? value[0] : value])));
}

export function wordFrom<K extends string>(params: QueryParams, name: string, words: Record<K, string>): K | undefined {
  return (Object.keys(words) as K[]).find((key) => words[key] === params.get(name));
}

export function offered(items: readonly { id: string }[], id: string | null | undefined): string | undefined {
  return items.find((item) => item.id === id)?.id;
}

export function withQuery(path: string, query: string | undefined): string {
  return query ? `${path}?${query}` : path;
}
