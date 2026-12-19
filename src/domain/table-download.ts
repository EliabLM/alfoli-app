import { churchFilePart, LEDGER_SHEET, ledgerCells, pesosCell, type Cell, type Column } from './church-export';
import { activeRange, rangeTitle } from './date-filters';
import type { EntryKind } from './entry-kinds';
import type { FundLedgerRow } from './fund-ledger';
import type { FundLedgerFilters } from './fund-ledger-filters';
import type { LedgerRow } from './ledger';
import { rowLegs, type FilterOptions, type LedgerFilters, type RowLeg } from './ledger-filters';
import { formatPesos, groupPesos, type Cents } from './money';
import { onlySet } from './query-filters';
import { clockLabel, dayLabel, localDate, longDayLabel } from './time';

export const DOWNLOAD_LIMIT = 5_000;

export type DownloadTable = 'LEDGER' | 'FUND_LEDGER';

export type Destination = 'EXCEL' | 'PRINT';

export type DownloadContext = {
  church: { name: string; nit: string | null; city: string | null };
  author: { name: string; role: 'TREASURER' | 'PASTOR' };
  at: Date;
};

export type LedgerDownload = { table: 'LEDGER'; rows: readonly LedgerRow[]; filters: LedgerFilters; options: FilterOptions; fundId?: string };

export type FundLedgerDownload = {
  table: 'FUND_LEDGER';
  fundId: string;
  fundName: string;
  rows: readonly FundLedgerRow[];
  filters: FundLedgerFilters;
  members: readonly { id: string; name: string }[];
};

export type DownloadRequest = LedgerDownload | FundLedgerDownload;

export type TableSums = { income: Cents; expense: Cents; net: Cents };

export type TableSheet = {
  name: string;
  fileName: string;
  heading: string[];
  columns: readonly Column[];
  rows: Cell[][];
  totals: Cell[];
  net: Cell[] | null;
  sums: TableSums;
  count: number;
};

export type TableDownload = { ok: true; sheet: TableSheet } | { ok: false; error: string };

export const PRINT_NOTICE = 'Documento interno de la iglesia: contiene datos personales';

export type PrintedRow = {
  date: string;
  title: string;
  detail: string | null;
  mark: string | null;
  account: string | null;
  status: string | null;
  income: string | null;
  expense: string | null;
  balance: string | null;
};

export type PrintedTotals = { label: string; income: string; expense: string; net: string };

export type PrintedSheet = {
  layout: DownloadTable;
  name: string;
  church: string;
  short: string;
  heading: string[];
  note: string | null;
  notice: string;
  balance: boolean;
  rows: PrintedRow[];
  totals: PrintedTotals;
  count: number;
};

export type PrintDownload = { ok: true; sheet: PrintedSheet } | { ok: false; error: string };

const TABLE_NAMES: Record<DownloadTable, string> = { LEDGER: 'Libro', FUND_LEDGER: 'Libro del fondo' };

const NOUNS: Record<DownloadTable, readonly [string, string]> = {
  LEDGER: ['movimiento', 'movimientos'],
  FUND_LEDGER: ['movimiento', 'movimientos'],
};

const EXTENSIONS = { EXCEL: '.xlsx' } as const;

const ROLE_WORDS = { TREASURER: 'tesorero', PASTOR: 'pastor' } as const;

const KIND_PLURALS: Record<EntryKind, string> = {
  TITHE: 'diezmos',
  ANONYMOUS_TITHE: 'diezmos anónimos',
  OFFERING: 'ofrendas',
  EXPENSE: 'gastos',
  ACCOUNT_TRANSFER: 'traslados entre cuentas',
  FUND_TRANSFER: 'traslados a un fondo',
  REVERSAL: 'anulaciones',
};

const STATUS_WORDS = { PENDING: 'Pendientes', RECONCILED: 'Conciliados' } as const;

const capital = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

const nameIn = (items: readonly { id: string; name: string }[], id: string | undefined) => (id && items.find((item) => item.id === id)?.name) || undefined;

export function filtersInWords(filters: LedgerFilters, options: FilterOptions): string {
  const kinds = filters.kinds?.length ? capital(new Intl.ListFormat('es', { type: 'conjunction' }).format(filters.kinds.map((kind) => KIND_PLURALS[kind]))) : undefined;
  return [
    kinds,
    nameIn(options.accounts, filters.accountId),
    nameIn(options.ministries, filters.ministryId),
    nameIn(options.lineItems, filters.lineItemId),
    nameIn(options.members, filters.memberId),
    filters.status && STATUS_WORDS[filters.status],
    rangeTitle(activeRange(filters)) || undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

const countOf = (count: number, [one, many]: readonly [string, string]) => `${groupPesos(String(count), { allowZero: true })} ${count === 1 ? one : many}`;

function headingOf(request: LedgerDownload, count: number, { church, author, at }: DownloadContext): string[] {
  const filters = filtersInWords(request.filters, request.options);
  return [
    [church.name, church.nit && `NIT ${church.nit}`, church.city].filter(Boolean).join(' · '),
    TABLE_NAMES[request.table],
    `Filtros: ${filters || 'ninguno'}`,
    `Generada el ${longDayLabel(localDate(at))} a las ${clockLabel(at)} por ${author.name}, ${ROLE_WORDS[author.role]} · ${countOf(count, NOUNS[request.table])}, de la más vieja a la más reciente.`,
  ];
}

function fileNameOf(request: LedgerDownload, destination: 'EXCEL', churchName: string): string {
  const { from, to } = activeRange(request.filters);
  const dates = from && to ? `-${from}-a-${to}` : from ? `-desde-${from}` : to ? `-hasta-${to}` : '';
  return `${churchFilePart(churchName)}-${TABLE_NAMES[request.table]}${dates}${EXTENSIONS[destination]}`;
}

function onlyDates(filters: LedgerFilters): boolean {
  return Object.entries(onlySet(filters)).every(([key, value]) => key === 'from' || key === 'to' || (Array.isArray(value) && value.length === 0));
}

const byDate = (a: LedgerRow, b: LedgerRow) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

type LedgerLine = { row: LedgerRow; side: number; leg: RowLeg; closes: boolean };

function ledgerLines({ rows, filters, fundId }: LedgerDownload): LedgerLine[] {
  return [...rows].sort(byDate).flatMap((row) => {
    const kept = rowLegs(row)
      .map((leg, side) => ({ row, side, leg }))
      .filter(({ leg }) => (!fundId || leg.fundId === fundId) && (!filters.accountId || leg.accountId === filters.accountId));
    return kept.map((line, index) => ({ ...line, closes: index === kept.length - 1 }));
  });
}

const BALANCE: Column = { header: 'Saldo', width: 16, kind: 'pesos' };

function totalsOf(columns: readonly Column[], label: string, sums: TableSums): Cell[] {
  const byHeader: Record<string, Cents> = { Ingreso: sums.income, Gasto: sums.expense, Neto: sums.net };
  return columns.map((column, index) => (index === 0 ? label : column.header in byHeader ? pesosCell(byHeader[column.header]) : null));
}

type Prepared = { count: number; balance: boolean; lines: LedgerLine[]; sums: TableSums; heading: string[]; label: string };

function prepare(request: LedgerDownload, context: DownloadContext): Prepared {
  const count = request.rows.length;
  const lines = ledgerLines(request);
  const sums = lines.reduce<TableSums>(
    (sum, { leg }) => ({ income: sum.income + (leg.income ?? 0n), expense: sum.expense + (leg.expense ?? 0n), net: sum.net + leg.net }),
    { income: 0n, expense: 0n, net: 0n },
  );
  return {
    count,
    balance: onlyDates(request.filters),
    lines,
    sums,
    heading: headingOf(request, count, context),
    label: `Totales · ${countOf(count, NOUNS[request.table])}`,
  };
}

function excelSheet(request: LedgerDownload, context: DownloadContext, { count, balance, lines, sums, heading, label }: Prepared): TableSheet {
  const columns = balance ? [...LEDGER_SHEET.columns, BALANCE] : LEDGER_SHEET.columns;
  return {
    name: TABLE_NAMES[request.table],
    fileName: fileNameOf(request, 'EXCEL', context.church.name),
    heading,
    columns,
    rows: lines.map(({ row, side, closes }) => {
      const cells = ledgerCells(row, side);
      return balance ? [...cells, closes ? pesosCell(row.balance) : null] : cells;
    }),
    totals: totalsOf(columns, label, sums),
    net: null,
    sums,
    count,
  };
}

export const NO_BALANCE_NOTE = 'Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.';

const slashDate = (date: string) => date.split('-').reverse().join('/');

const markOf = ({ reversal, reversed, reversedOn }: LedgerRow): string | null =>
  reversal ? 'Anulación' : reversed ? (reversedOn ? `Anulado el ${dayLabel(reversedOn).replaceAll('-', ' ')}` : 'Anulado') : null;

const detailOf = ({ type, ministryName, lineItemName }: LedgerRow): string | null =>
  type === 'EXPENSE' ? [ministryName, lineItemName].filter(Boolean).join(' · ') || null : null;

const optionalPesosText = (cents: Cents | null): string | null => (cents === null ? null : formatPesos(cents));

function printedSheet(request: LedgerDownload, context: DownloadContext, { count, balance, lines, sums, heading, label }: Prepared): PrintedSheet {
  const name = TABLE_NAMES[request.table];
  const filters = filtersInWords(request.filters, request.options);
  return {
    layout: request.table,
    name,
    church: context.church.name,
    short: filters ? `${name} · ${filters}` : name,
    heading,
    note: balance ? null : NO_BALANCE_NOTE,
    notice: PRINT_NOTICE,
    balance,
    rows: lines.map(({ row, leg, closes }) => ({
      date: slashDate(row.date),
      title: row.concept,
      detail: detailOf(row),
      mark: markOf(row),
      account: leg.accountName,
      status: row.reconciled ? 'Conciliado' : 'Pendiente',
      income: optionalPesosText(leg.income),
      expense: optionalPesosText(leg.expense),
      balance: balance && closes ? formatPesos(row.balance) : null,
    })),
    totals: { label, income: formatPesos(sums.income), expense: formatPesos(sums.expense), net: formatPesos(sums.net) },
    count,
  };
}

export function tableSheet(request: DownloadRequest, destination: 'EXCEL', context: DownloadContext): TableDownload;
export function tableSheet(request: DownloadRequest, destination: 'PRINT', context: DownloadContext): PrintDownload;
export function tableSheet(request: DownloadRequest, destination: Destination, context: DownloadContext): TableDownload | PrintDownload {
  if (request.table === 'FUND_LEDGER') throw new Error('Sin hacer');
  const count = request.rows.length;
  const noun = NOUNS[request.table];
  if (count > DOWNLOAD_LIMIT) {
    return { ok: false, error: `Son ${countOf(count, noun)}; acote las fechas o los filtros para descargar hasta ${groupPesos(String(DOWNLOAD_LIMIT))}.` };
  }
  const prepared = prepare(request, context);
  return destination === 'PRINT'
    ? { ok: true, sheet: printedSheet(request, context, prepared) }
    : { ok: true, sheet: excelSheet(request, context, prepared) };
}

type SnapshotValue = string | string[];

export function downloadSnapshot(request: DownloadRequest): Record<string, SnapshotValue> {
  if (request.table === 'FUND_LEDGER') throw new Error('Sin hacer');
  const { table, filters } = request;
  const { from, to } = activeRange(filters);
  const values: Record<string, SnapshotValue | undefined> = {
    table,
    kinds: filters.kinds?.length ? filters.kinds : undefined,
    accountId: filters.accountId,
    ministryId: filters.ministryId,
    lineItemId: filters.lineItemId,
    memberId: filters.memberId,
    entryStatus: filters.status,
    from,
    to,
  };
  return Object.fromEntries(Object.entries(values).filter((entry): entry is [string, SnapshotValue] => entry[1] !== undefined));
}
