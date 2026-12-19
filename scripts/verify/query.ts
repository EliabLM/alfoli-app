import pg from 'pg';
import { assertSafeDatabase } from './guard';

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

const STATEMENT_TIMEOUT_MS = 15_000;
const DATE_OID = 1082;

const types = {
  getTypeParser: ((oid: number, format?: string) =>
    oid === DATE_OID ? (value: string) => value : pg.types.getTypeParser(oid, format as 'text')) as typeof pg.types.getTypeParser,
};

export async function runReadOnlyQuery(appUrl: string, sql: string, options: QueryOptions = {}): Promise<QueryResult> {
  assertSafeDatabase(appUrl);
  const client = new pg.Client({ connectionString: appUrl });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [options.churchId ?? '']);
    const result = await client.query({ name: 'verify-read-only-query', text: sql, rowMode: 'array', types });
    return { columns: result.fields.map((field) => field.name), rows: result.rows as unknown[][] };
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}
