import { churchFilePart, dayCell, LEDGER_SHEET, ledgerCells, pesosCell, type Cell, type Column } from './church-export';
import { activeRange, rangeTitle } from './date-filters';
import type { EntryKind } from './entry-kinds';
import type { FundLedgerRow } from './fund-ledger';
import { FUND_SIDES, type FundLedgerFilters } from './fund-ledger-filters';
import type { LedgerRow } from './ledger';
import { rowLegs, type FilterOptions, type LedgerFilters, type RowLeg } from './ledger-filters';
import type { MemberFilters } from './member-filters';
import { MEMBER_TYPE_LABELS, type Member, type TitheFigures } from './members';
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

export type MemberDownloadRow = Member & TitheFigures;

export type MembersDownload = { table: 'MEMBERS'; rows: readonly MemberDownloadRow[]; filters: MemberFilters; claims: boolean };

export type MemberSums = { tithes: number; total: Cents };

export type TableSums = { income: Cents; expense: Cents; net: Cents };

export type TableSheet = {
  name: string;
  fileName: string;
  heading: string[];
  columns: readonly Column[];
  rows: Cell[][];
  totals: Cell[];
  net: Cell[] | null;
  sums: TableSums | MemberSums;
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

export type PrintedMember = {
  name: string;
  type: string;
  tithes: string;
  lastTithe: string;
  total: string;
  status: string;
  mark: string | null;
};

export type PrintedMembersSheet = {
  layout: 'MEMBERS';
  name: string;
  church: string;
  short: string;
  heading: string[];
  note: null;
  notice: string;
  rows: PrintedMember[];
  totals: { label: string; tithes: string; total: string };
  count: number;
};

export type MembersPrintDownload = { ok: true; sheet: PrintedMembersSheet } | { ok: false; error: string };

const TABLE_NAMES: Record<DownloadTable, string> = { LEDGER: 'Libro', FUND_LEDGER: 'Libro del fondo' };

const MEMBERS_NAME = 'Miembros';

const NOUNS: Record<DownloadTable, readonly [string, string]> = {
  LEDGER: ['movimiento', 'movimientos'],
  FUND_LEDGER: ['movimiento', 'movimientos'],
};

const MEMBER_NOUN = ['miembro', 'miembros'] as const;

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

export function fundFiltersInWords(filters: FundLedgerFilters): string {
  const sides = FUND_SIDES.filter((side) => filters.sides?.includes(side.id)).map((side) => side.word);
  return [sides.length ? capital(new Intl.ListFormat('es', { type: 'conjunction' }).format(sides)) : undefined, rangeTitle(activeRange(filters)) || undefined]
    .filter(Boolean)
    .join(' · ');
}

const wordsOf = (request: DownloadRequest): string =>
  request.table === 'LEDGER' ? filtersInWords(request.filters, request.options) : fundFiltersInWords(request.filters);

const titleOf = (request: DownloadRequest): string =>
  request.table === 'LEDGER' ? TABLE_NAMES.LEDGER : `${TABLE_NAMES.FUND_LEDGER} ${request.fundName}`;

const countOf = (count: number, [one, many]: readonly [string, string]) => `${groupPesos(String(count), { allowZero: true })} ${count === 1 ? one : many}`;

type HeadingParts = { title: string; words: string; count: number; noun: readonly [string, string]; order: string };

function headingFrom({ title, words, count, noun, order }: HeadingParts, { church, author, at }: DownloadContext): string[] {
  return [
    [church.name, church.nit && `NIT ${church.nit}`, church.city].filter(Boolean).join(' · '),
    title,
    `Filtros: ${words || 'ninguno'}`,
    `Generada el ${longDayLabel(localDate(at))} a las ${clockLabel(at)} por ${author.name}, ${ROLE_WORDS[author.role]} · ${countOf(count, noun)}${order}`,
  ];
}

const ORDER = ', de la más vieja a la más reciente.';

function headingOf(request: DownloadRequest, count: number, context: DownloadContext): string[] {
  return headingFrom({ title: titleOf(request), words: wordsOf(request), count, noun: NOUNS[request.table], order: ORDER }, context);
}

function fileNameOf(request: DownloadRequest, destination: 'EXCEL', churchName: string): string {
  const { from, to } = activeRange(request.filters);
  const dates = from && to ? `-${from}-a-${to}` : from ? `-desde-${from}` : to ? `-hasta-${to}` : '';
  const table = request.table === 'LEDGER' ? TABLE_NAMES.LEDGER : churchFilePart(request.fundName);
  return `${churchFilePart(churchName)}-${table}${dates}${EXTENSIONS[destination]}`;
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

function totalsOf(columns: readonly Column[], label: string, byHeader: Record<string, Cents>): Cell[] {
  return columns.map((column, index) => (index === 0 ? label : column.header in byHeader ? pesosCell(byHeader[column.header]) : null));
}

type Common = { count: number; balance: boolean; sums: TableSums; heading: string[]; label: string; title: string; words: string };

function common(request: DownloadRequest, context: DownloadContext, balance: boolean, sums: TableSums): Common {
  const count = request.rows.length;
  return {
    count,
    balance,
    sums,
    heading: headingOf(request, count, context),
    label: `Totales · ${countOf(count, NOUNS[request.table])}`,
    title: titleOf(request),
    words: wordsOf(request),
  };
}

function ledgerExcel(request: LedgerDownload, context: DownloadContext): TableSheet {
  const lines = ledgerLines(request);
  const sums = lines.reduce<TableSums>(
    (sum, { leg }) => ({ income: sum.income + (leg.income ?? 0n), expense: sum.expense + (leg.expense ?? 0n), net: sum.net + leg.net }),
    { income: 0n, expense: 0n, net: 0n },
  );
  const { count, balance, heading, label } = common(request, context, onlyDates(request.filters), sums);
  const columns = balance ? [...LEDGER_SHEET.columns, BALANCE] : LEDGER_SHEET.columns;
  return {
    name: TABLE_NAMES.LEDGER,
    fileName: fileNameOf(request, 'EXCEL', context.church.name),
    heading,
    columns,
    rows: lines.map(({ row, side, closes }) => {
      const cells = ledgerCells(row, side);
      return balance ? [...cells, closes ? pesosCell(row.balance) : null] : cells;
    }),
    totals: totalsOf(columns, label, { Ingreso: sums.income, Gasto: sums.expense, Neto: sums.net }),
    net: null,
    sums,
    count,
  };
}

export const NO_BALANCE_NOTE = 'Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.';

const slashDate = (date: string) => date.split('-').reverse().join('/');

const markOf = ({ reversal, reversed, reversedOn }: Pick<LedgerRow, 'reversal' | 'reversed' | 'reversedOn'>): string | null =>
  reversal ? 'Anulación' : reversed ? (reversedOn ? `Anulado el ${dayLabel(reversedOn).replaceAll('-', ' ')}` : 'Anulado') : null;

const detailOf = ({ type, ministryName, lineItemName }: LedgerRow): string | null =>
  type === 'EXPENSE' ? [ministryName, lineItemName].filter(Boolean).join(' · ') || null : null;

const optionalPesosText = (cents: Cents | null): string | null => (cents === null ? null : formatPesos(cents));

function printedFrom({ count, balance, sums, heading, label, title, words }: Common, context: DownloadContext, name: string, layout: DownloadTable, rows: PrintedRow[]): PrintedSheet {
  return {
    layout,
    name,
    church: context.church.name,
    short: words ? `${title} · ${words}` : title,
    heading,
    note: balance ? null : NO_BALANCE_NOTE,
    notice: PRINT_NOTICE,
    balance,
    rows,
    totals: { label, income: formatPesos(sums.income), expense: formatPesos(sums.expense), net: formatPesos(sums.net) },
    count,
  };
}

function ledgerPrinted(request: LedgerDownload, context: DownloadContext): PrintedSheet {
  const lines = ledgerLines(request);
  const sums = lines.reduce<TableSums>(
    (sum, { leg }) => ({ income: sum.income + (leg.income ?? 0n), expense: sum.expense + (leg.expense ?? 0n), net: sum.net + leg.net }),
    { income: 0n, expense: 0n, net: 0n },
  );
  const shared = common(request, context, onlyDates(request.filters), sums);
  const rows = lines.map(({ row, leg, closes }) => ({
    date: slashDate(row.date),
    title: row.concept,
    detail: detailOf(row),
    mark: markOf(row),
    account: leg.accountName,
    status: row.reconciled ? 'Conciliado' : 'Pendiente',
    income: optionalPesosText(leg.income),
    expense: optionalPesosText(leg.expense),
    balance: shared.balance && closes ? formatPesos(row.balance) : null,
  }));
  return printedFrom(shared, context, TABLE_NAMES.LEDGER, 'LEDGER', rows);
}

const FUND_COLUMNS: readonly Column[] = [
  { header: 'Fecha', width: 13, kind: 'day' },
  { header: 'Concepto', width: 40, kind: 'text' },
  { header: 'Entra', width: 16, kind: 'pesos' },
  { header: 'Sale', width: 16, kind: 'pesos' },
];

const FUND_EXTRAS: readonly Column[] = [
  { header: 'Tipo', width: 24, kind: 'text' },
  { header: 'Estado', width: 14, kind: 'text' },
  { header: 'Miembro', width: 26, kind: 'text' },
  { header: 'Anulación', width: 16, kind: 'text' },
  { header: 'Motivo de la anulación', width: 36, kind: 'text' },
];

const FUND_TYPE_NAMES: Record<FundLedgerRow['type'], string> = {
  OPENING_BALANCE: 'Saldo inicial',
  OUTFLOW: 'Salida',
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
  FUND_TRANSFER: 'Traslado a un fondo',
  ACCOUNT_TRANSFER: 'Traslado entre cuentas',
  REVERSAL: 'Anulación',
};

const oldestFirst = (rows: readonly FundLedgerRow[]) => [...rows].reverse();

const optionalCell = (cents: Cents | null): number | null => (cents === null ? null : pesosCell(cents));

function fundSums(rows: readonly FundLedgerRow[]): TableSums {
  const income = rows.reduce((sum, row) => sum + (row.in ?? 0n), 0n);
  const expense = rows.reduce((sum, row) => sum + (row.out ?? 0n), 0n);
  return { income, expense, net: income - expense };
}

function fundExcel(request: FundLedgerDownload, context: DownloadContext): TableSheet {
  const sums = fundSums(request.rows);
  const { count, balance, heading, label } = common(request, context, !request.filters.sides?.length, sums);
  const columns = balance ? [...FUND_COLUMNS, BALANCE, ...FUND_EXTRAS] : [...FUND_COLUMNS, ...FUND_EXTRAS];
  const memberName = (id: string | undefined) => (id && request.members.find((member) => member.id === id)?.name) || null;
  return {
    name: TABLE_NAMES.FUND_LEDGER,
    fileName: fileNameOf(request, 'EXCEL', context.church.name),
    heading,
    columns,
    rows: oldestFirst(request.rows).map((row) => [
      dayCell(row.date),
      row.concept,
      optionalCell(row.in),
      optionalCell(row.out),
      ...(balance ? [pesosCell(row.balance)] : []),
      FUND_TYPE_NAMES[row.type],
      row.source === 'ENTRY' ? (row.reconciled ? 'Conciliado' : 'Pendiente') : null,
      memberName(row.memberId),
      row.reversal ? 'Anulación' : row.reversed ? 'Anulado después' : null,
      row.reversal ? row.reversal.reason : null,
    ]),
    totals: totalsOf(columns, label, { Entra: sums.income, Sale: sums.expense }),
    net: totalsOf(columns, 'Neto (entra − sale)', { Entra: sums.net }),
    sums,
    count,
  };
}

function fundPrinted(request: FundLedgerDownload, context: DownloadContext): PrintedSheet {
  const shared = common(request, context, !request.filters.sides?.length, fundSums(request.rows));
  const rows = oldestFirst(request.rows).map((row) => ({
    date: slashDate(row.date),
    title: row.concept,
    detail: null,
    mark: markOf(row),
    account: null,
    status: null,
    income: optionalPesosText(row.in),
    expense: optionalPesosText(row.out),
    balance: shared.balance ? formatPesos(row.balance) : null,
  }));
  return printedFrom(shared, context, TABLE_NAMES.FUND_LEDGER, 'FUND_LEDGER', rows);
}

const MEMBER_STATUS_WORDS = { ACTIVE: 'Activos', INACTIVE: 'Desactivados' } as const;

function memberFiltersInWords({ search, status }: MemberFilters): string {
  return [search?.trim() && `Búsqueda «${search.trim()}»`, status && MEMBER_STATUS_WORDS[status]].filter(Boolean).join(' · ');
}

const CLAIM_MARK = 'Reclamo en trámite';

const MEMBER_COLUMNS: readonly Column[] = [
  { header: 'Nombre', width: 34, kind: 'text' },
  { header: 'Tipo', width: 12, kind: 'text' },
  { header: 'Diezmos', width: 10, kind: 'text' },
  { header: 'Último diezmo', width: 15, kind: 'day' },
  { header: 'Total', width: 16, kind: 'pesos' },
  { header: 'Estado', width: 14, kind: 'text' },
];

const CLAIM_COLUMN: Column = { header: CLAIM_MARK, width: 20, kind: 'text' };

type MemberParts = { count: number; sums: MemberSums; label: string; words: string };

function memberParts({ rows, filters }: MembersDownload): MemberParts {
  const count = rows.length;
  return {
    count,
    sums: { tithes: rows.reduce((sum, { titheCount }) => sum + titheCount, 0), total: rows.reduce((sum, { total }) => sum + total, 0n) },
    label: `Totales · ${countOf(count, MEMBER_NOUN)}`,
    words: memberFiltersInWords(filters),
  };
}

const memberHeading = ({ count, words }: MemberParts, context: DownloadContext) =>
  headingFrom({ title: MEMBERS_NAME, words, count, noun: MEMBER_NOUN, order: '.' }, context);

function membersExcel(request: MembersDownload, context: DownloadContext): TableSheet {
  const parts = memberParts(request);
  const columns = request.claims ? [...MEMBER_COLUMNS, CLAIM_COLUMN] : MEMBER_COLUMNS;
  const totals: Cell[] = columns.map((item) =>
    item.header === 'Nombre' ? parts.label : item.header === 'Diezmos' ? parts.sums.tithes : item.header === 'Total' ? pesosCell(parts.sums.total) : null,
  );
  return {
    name: MEMBERS_NAME,
    fileName: `${churchFilePart(context.church.name)}-${MEMBERS_NAME}${EXTENSIONS.EXCEL}`,
    heading: memberHeading(parts, context),
    columns,
    rows: request.rows.map((member) => [
      member.name,
      MEMBER_TYPE_LABELS[member.type],
      member.titheCount,
      member.lastTitheOn ? dayCell(member.lastTitheOn) : null,
      pesosCell(member.total),
      member.active ? 'Activo' : 'Desactivado',
      ...(request.claims ? [member.claimSince ? 'Sí' : null] : []),
    ]),
    totals,
    net: null,
    sums: parts.sums,
    count: parts.count,
  };
}

const NOTHING = '—';

function membersPrinted(request: MembersDownload, context: DownloadContext): PrintedMembersSheet {
  const parts = memberParts(request);
  return {
    layout: 'MEMBERS',
    name: MEMBERS_NAME,
    church: context.church.name,
    short: parts.words ? `${MEMBERS_NAME} · ${parts.words}` : MEMBERS_NAME,
    heading: memberHeading(parts, context),
    note: null,
    notice: PRINT_NOTICE,
    rows: request.rows.map((member) => ({
      name: member.name,
      type: MEMBER_TYPE_LABELS[member.type],
      tithes: String(member.titheCount),
      lastTithe: member.lastTitheOn ? slashDate(member.lastTitheOn) : NOTHING,
      total: member.total === 0n ? NOTHING : formatPesos(member.total),
      status: member.active ? 'Activo' : 'Desactivado',
      mark: request.claims && member.claimSince ? CLAIM_MARK : null,
    })),
    totals: { label: parts.label, tithes: String(parts.sums.tithes), total: formatPesos(parts.sums.total) },
    count: parts.count,
  };
}

export function tableSheet(request: DownloadRequest | MembersDownload, destination: 'EXCEL', context: DownloadContext): TableDownload;
export function tableSheet(request: MembersDownload, destination: 'PRINT', context: DownloadContext): MembersPrintDownload;
export function tableSheet(request: DownloadRequest, destination: 'PRINT', context: DownloadContext): PrintDownload;
export function tableSheet(request: DownloadRequest | MembersDownload, destination: Destination, context: DownloadContext): TableDownload | PrintDownload | MembersPrintDownload {
  const count = request.rows.length;
  if (count > DOWNLOAD_LIMIT) {
    return { ok: false, error: `Son ${countOf(count, request.table === 'MEMBERS' ? MEMBER_NOUN : NOUNS[request.table])}; acote las fechas o los filtros para descargar hasta ${groupPesos(String(DOWNLOAD_LIMIT))}.` };
  }
  if (request.table === 'MEMBERS') return destination === 'PRINT' ? { ok: true, sheet: membersPrinted(request, context) } : { ok: true, sheet: membersExcel(request, context) };
  if (destination === 'PRINT') return { ok: true, sheet: request.table === 'LEDGER' ? ledgerPrinted(request, context) : fundPrinted(request, context) };
  return { ok: true, sheet: request.table === 'LEDGER' ? ledgerExcel(request, context) : fundExcel(request, context) };
}

type SnapshotValue = string | string[];

function ledgerSnapshot({ filters }: LedgerDownload, from: string | undefined, to: string | undefined): Record<string, SnapshotValue | undefined> {
  return {
    kinds: filters.kinds?.length ? filters.kinds : undefined,
    accountId: filters.accountId,
    ministryId: filters.ministryId,
    lineItemId: filters.lineItemId,
    memberId: filters.memberId,
    entryStatus: filters.status,
    from,
    to,
  };
}

export function downloadSnapshot(request: DownloadRequest | MembersDownload): Record<string, SnapshotValue> {
  if (request.table === 'MEMBERS') {
    const { search, status } = request.filters;
    return Object.fromEntries(Object.entries({ table: request.table, search: search?.trim() || undefined, status }).filter((entry): entry is [string, string] => entry[1] !== undefined));
  }
  const { from, to } = activeRange(request.filters);
  const values: Record<string, SnapshotValue | undefined> = {
    table: request.table,
    ...(request.table === 'FUND_LEDGER'
      ? { fundId: request.fundId, sides: request.filters.sides?.length ? request.filters.sides : undefined, from, to }
      : ledgerSnapshot(request, from, to)),
  };
  return Object.fromEntries(Object.entries(values).filter((entry): entry is [string, SnapshotValue] => entry[1] !== undefined));
}
