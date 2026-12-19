import type { Change } from './audit';
import { ENTRY_KINDS, entryKind, type EntryKind } from './entry-kinds';
import type { FundKind } from './funds';
import type { LineItemKind, LineItemType } from './line-items';
import type { LedgerRow } from './ledger';
import { MEMBER_TYPE_LABELS, type MemberType } from './members';
import { rowLegs } from './ledger-filters';
import { decimalFromCents, type Cents } from './money';

export type CellKind = 'text' | 'pesos' | 'day' | 'moment';

export type Cell = string | number | Date | null;

export type Column = { header: string; width: number; kind: CellKind };

export type SheetDefinition = { name: string; columns: readonly Column[] };

const text = (header: string, width: number): Column => ({ header, width, kind: 'text' });
const pesos = (header: string, width = 16): Column => ({ header, width, kind: 'pesos' });
const day = (header: string, width = 13): Column => ({ header, width, kind: 'day' });
const moment = (header: string, width = 19): Column => ({ header, width, kind: 'moment' });

export const LEDGER_SHEET: SheetDefinition = {
  name: 'Libro',
  columns: [
    day('Fecha'),
    text('Tipo', 24),
    text('Concepto', 40),
    text('Fondo', 22),
    text('Cuenta', 22),
    text('Hacia', 24),
    text('Ministerio', 22),
    text('Rubro', 22),
    text('Miembro', 26),
    pesos('Ingreso'),
    pesos('Gasto'),
    pesos('Neto'),
    text('Conciliación', 14),
    text('Anulación', 16),
    text('Motivo de la anulación', 36),
    text('Persona vinculada', 18),
  ],
};

export const MEMBERS_SHEET: SheetDefinition = {
  name: 'Miembros',
  columns: [text('Nombre', 36), text('Tipo', 14), text('Estado', 12), day('Reclamo en trámite desde', 24)],
};

export const FUNDS_SHEET: SheetDefinition = {
  name: 'Fondos',
  columns: [text('Nombre', 30), text('Tipo', 20), text('Estado', 12), text('Restringido', 14), pesos('Saldo')],
};

export const MINISTRIES_SHEET: SheetDefinition = {
  name: 'Ministerios',
  columns: [text('Nombre', 30), text('Tipo', 18), text('Estado', 12)],
};

export const LINE_ITEMS_SHEET: SheetDefinition = {
  name: 'Rubros',
  columns: [
    text('Nombre', 30),
    text('Tipo', 22),
    text('Clase', 20),
    text('Ministerio por defecto', 26),
    text('Fondo de destino', 26),
    text('Estado', 12),
  ],
};

export const ACCOUNTS_SHEET: SheetDefinition = {
  name: 'Cuentas',
  columns: [text('Nombre', 30), text('Tipo', 14), text('Estado', 12), pesos('Saldo')],
};

export const RECONCILIATIONS_SHEET: SheetDefinition = {
  name: 'Conciliaciones',
  columns: [
    text('Título', 30),
    text('Estado', 12),
    day('Quincena'),
    day('Reunión'),
    moment('Abierta el'),
    text('Abierta por', 26),
    moment('Cerrada el'),
    text('Cerrada por', 26),
    pesos('Efectivo contado'),
    pesos('Traslado al Diezmo de diezmos', 28),
    text('Presentes', 50),
  ],
};

export const OUTFLOWS_SHEET: SheetDefinition = {
  name: 'Salidas',
  columns: [text('Fondo', 26), day('Fecha'), text('Concepto', 40), pesos('Monto'), moment('Registrada el'), text('Registrada por', 26)],
};

export const TOTALS_SHEET: SheetDefinition = {
  name: 'Totales',
  columns: [text('Concepto', 44), pesos('Monto')],
};

export const AUDIT_SHEET: SheetDefinition = {
  name: 'Bitácora',
  columns: [moment('Fecha y hora'), text('Quién', 26), text('Rol', 12), text('Qué hizo', 36), text('Sobre qué', 40), text('Cambios', 70)],
};

export const EXPORT_SHEETS: readonly SheetDefinition[] = [
  LEDGER_SHEET,
  MEMBERS_SHEET,
  FUNDS_SHEET,
  MINISTRIES_SHEET,
  LINE_ITEMS_SHEET,
  ACCOUNTS_SHEET,
  RECONCILIATIONS_SHEET,
  OUTFLOWS_SHEET,
  TOTALS_SHEET,
  AUDIT_SHEET,
];

const FORBIDDEN_IN_FILE_NAMES = /[\\/:*?"<>|\u0000-\u001f]/g;

export function churchFilePart(churchName: string): string {
  return churchName.replace(FORBIDDEN_IN_FILE_NAMES, ' ').replace(/\s+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'Iglesia';
}

export function exportFileName(churchName: string, today: string): string {
  return `${churchFilePart(churchName)}-${today}.xlsx`;
}

export function downloadHeader(fileName: string): string {
  const plain = fileName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

export function pesosCell(cents: Cents): number {
  return Number(decimalFromCents(cents));
}

const optionalPesos = (cents: Cents | null): number | null => (cents === null ? null : pesosCell(cents));

export function dayCell(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000;

export function momentCell(instant: Date): Date {
  return new Date(instant.getTime() - BOGOTA_OFFSET_MS);
}

const optionalDay = (date: string | null): Date | null => (date === null ? null : dayCell(date));
const optionalMoment = (instant: Date | null): Date | null => (instant === null ? null : momentCell(instant));

const activeWord = (active: boolean) => (active ? 'Activo' : 'Inactivo');
const yesNo = (value: boolean) => (value ? 'Sí' : 'No');

const entryKindName = (kind: EntryKind): string => ENTRY_KINDS.find((item) => item.id === kind)?.name ?? '';

export function ledgerCells(row: LedgerRow, side = 0): Cell[] {
  const kind = entryKind(row);
  const leg = rowLegs(row)[side];
  const destination = row.transfer && side === 0 ? (row.transfer.toFundName ?? row.transfer.toAccountName) : null;
  return [
    dayCell(row.date),
    row.type === 'OPENING_BALANCE' ? 'Saldo inicial' : kind ? entryKindName(kind) : '',
    row.concept,
    leg.fundName,
    leg.accountName,
    destination,
    row.ministryName,
    row.lineItemName,
    row.memberName,
    optionalPesos(leg.income),
    optionalPesos(leg.expense),
    pesosCell(leg.net),
    row.reconciled ? 'Conciliado' : 'Pendiente',
    row.reversal ? 'Anulación' : row.reversed ? 'Anulado después' : null,
    row.reversal ? row.reversal.reason : null,
    row.relatedParty ? 'Sí' : null,
  ];
}

export type TotalsSheetRow = { funds: Cents; outflows: Cents; book: Cents };

export function totalsRows({ funds, outflows, book }: TotalsSheetRow): Cell[][] {
  return [
    ['Saldo de los fondos', pesosCell(funds)],
    ['Salidas de los fondos', pesosCell(outflows)],
    ['Suma de la columna Neto del Libro', pesosCell(book)],
  ];
}

export function ledgerSheetRows(row: LedgerRow): Cell[][] {
  return rowLegs(row).map((_, side) => ledgerCells(row, side));
}

export type MemberSheetRow = { name: string; type: MemberType; active: boolean; claimSince: string | null };

export function memberCells(member: MemberSheetRow): Cell[] {
  return [member.name, MEMBER_TYPE_LABELS[member.type], activeWord(member.active), optionalDay(member.claimSince)];
}

const FUND_KIND_NAMES: Record<FundKind, string> = {
  GENERAL: 'General',
  TITHE_OF_TITHES: 'Diezmo de diezmos',
  REGULAR: 'Apartado',
  RETIRED: 'Retirado',
};

export type FundSheetRow = { name: string; kind: FundKind; active: boolean; restricted: boolean; balance: Cents };

export function fundCells(fund: FundSheetRow): Cell[] {
  return [fund.name, FUND_KIND_NAMES[fund.kind], activeWord(fund.active), yesNo(fund.restricted), pesosCell(fund.balance)];
}

const MINISTRY_KIND_NAMES = { REGULAR: 'Regular', ADMINISTRATION: 'Administración', PRAISE: 'Alabanzas' } as const;

export type MinistrySheetRow = { name: string; kind: keyof typeof MINISTRY_KIND_NAMES; active: boolean };

export function ministryCells(ministry: MinistrySheetRow): Cell[] {
  return [ministry.name, MINISTRY_KIND_NAMES[ministry.kind], activeWord(ministry.active)];
}

const LINE_ITEM_TYPE_NAMES: Record<LineItemType, string> = { PAYMENT: 'Pago', TRANSFER: 'Traslado a un fondo' };

const LINE_ITEM_KIND_NAMES: Record<LineItemKind, string> = {
  REGULAR: 'Regular',
  TITHE_OF_TITHES: 'Diezmo de diezmos',
  PAYROLL: 'Nómina',
  OTHER_EXPENSES: 'Otros gastos',
};

export type LineItemSheetRow = {
  name: string;
  type: LineItemType;
  kind: LineItemKind;
  ministryName: string | null;
  toFundName: string | null;
  active: boolean;
};

export function lineItemCells(item: LineItemSheetRow): Cell[] {
  return [
    item.name,
    LINE_ITEM_TYPE_NAMES[item.type],
    LINE_ITEM_KIND_NAMES[item.kind],
    item.ministryName,
    item.toFundName,
    activeWord(item.active),
  ];
}

export type AccountSheetRow = { name: string; kind: 'CASH' | 'REGULAR'; active: boolean; balance: Cents };

export function accountCells(account: AccountSheetRow): Cell[] {
  return [account.name, account.kind === 'CASH' ? 'Efectivo' : 'Cuenta', activeWord(account.active), pesosCell(account.balance)];
}

export type ReconciliationSheetRow = {
  title: string;
  status: 'OPEN' | 'CLOSED';
  fortnight: string;
  meetingDate: string;
  openedAt: Date;
  openedBy: string;
  closedAt: Date | null;
  closedBy: string | null;
  countedCash: Cents | null;
  titheTransfer: Cents | null;
  attendees: readonly string[];
};

export function reconciliationCells(item: ReconciliationSheetRow): Cell[] {
  return [
    item.title,
    item.status === 'CLOSED' ? 'Cerrada' : 'Abierta',
    dayCell(item.fortnight),
    dayCell(item.meetingDate),
    momentCell(item.openedAt),
    item.openedBy,
    optionalMoment(item.closedAt),
    item.closedBy,
    optionalPesos(item.countedCash),
    optionalPesos(item.titheTransfer),
    item.attendees.length ? item.attendees.join(', ') : null,
  ];
}

export type OutflowSheetRow = { fundName: string; date: string; concept: string; amount: Cents; recordedAt: Date; recordedBy: string };

export function outflowCells(outflow: OutflowSheetRow): Cell[] {
  return [outflow.fundName, dayCell(outflow.date), outflow.concept, pesosCell(outflow.amount), momentCell(outflow.recordedAt), outflow.recordedBy];
}

export function changesText(changes: readonly Change[]): string {
  return changes.map((change) => `${change.field}: ${change.before ?? '—'} → ${change.after ?? '—'}`).join('; ');
}

export type AuditSheetRow = {
  at: Date;
  who: { name: string; role: 'TREASURER' | 'PASTOR' | null };
  label: { badge: string };
  what: string;
  changes: readonly Change[];
  reversal: readonly Change[] | null;
};

const ROLE_NAMES = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

export function auditCells(row: AuditSheetRow): Cell[] {
  const changes = changesText(row.reversal ?? row.changes);
  return [momentCell(row.at), row.who.name, row.who.role ? ROLE_NAMES[row.who.role] : null, row.label.badge, row.what, changes || null];
}
