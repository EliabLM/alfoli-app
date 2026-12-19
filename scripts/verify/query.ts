export type QueryResult = { columns: string[]; rows: unknown[][] };

function cell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Date) return value.toISOString();
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return text.replace(/\s*\n\s*/g, ' ');
}

export function formatTable(result: QueryResult): string {
  const body = result.rows.map((row) => row.map(cell));
  const widths = result.columns.map((name, index) => Math.max(name.length, ...body.map((row) => row[index].length)));
  const line = (cells: string[]) =>
    cells
      .map((text, index) => (index === cells.length - 1 ? text : text.padEnd(widths[index])))
      .join(' | ')
      .trimEnd();
  const rule = widths.map((width) => '-'.repeat(width)).join('-+-');
  const count = result.rows.length === 1 ? '(1 fila)' : `(${result.rows.length} filas)`;
  return [line(result.columns), rule, ...body.map(line), count].join('\n');
}

export type QueryOptions = { churchId?: string };

export async function runReadOnlyQuery(appUrl: string, sql: string, options: QueryOptions = {}): Promise<QueryResult> {
  void appUrl;
  void sql;
  void options;
  return { columns: [], rows: [] };
}
