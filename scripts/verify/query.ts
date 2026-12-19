export type QueryResult = { columns: string[]; rows: unknown[][] };

export function formatTable(result: QueryResult): string {
  void result;
  return '';
}
