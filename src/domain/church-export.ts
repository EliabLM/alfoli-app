import type { Change } from './audit';
import type { FundKind } from './funds';
import type { LineItemKind, LineItemType } from './line-items';
import type { LedgerRow } from './ledger';
import type { MemberType } from './members';
import type { Cents } from './money';

export type CellKind = 'text' | 'pesos' | 'day' | 'moment';

export type Cell = string | number | Date | null;

export type Column = { header: string; width: number; kind: CellKind };

export type SheetDefinition = { name: string; columns: readonly Column[] };

const NONE: SheetDefinition = { name: '', columns: [] };

export const LEDGER_SHEET = NONE;
export const MEMBERS_SHEET = NONE;
export const FUNDS_SHEET = NONE;
export const MINISTRIES_SHEET = NONE;
export const LINE_ITEMS_SHEET = NONE;
export const ACCOUNTS_SHEET = NONE;
export const RECONCILIATIONS_SHEET = NONE;
export const OUTFLOWS_SHEET = NONE;
export const AUDIT_SHEET = NONE;

export const EXPORT_SHEETS: readonly SheetDefinition[] = [];

export const exportFileName = (churchName: string, today: string): string => (churchName && today ? '' : '');

export const pesosCell = (cents: Cents): number => (cents ? 0 : 0);

export const dayCell = (date: string): Date => new Date(date ? 0 : 0);

export const momentCell = (instant: Date): Date => new Date(instant ? 0 : 0);

export type MemberSheetRow = { name: string; type: MemberType; active: boolean; claimSince: string | null };

export type FundSheetRow = { name: string; kind: FundKind; active: boolean; restricted: boolean; balance: Cents };

export type MinistrySheetRow = { name: string; kind: 'REGULAR' | 'ADMINISTRATION' | 'PRAISE'; active: boolean };

export type LineItemSheetRow = {
  name: string;
  type: LineItemType;
  kind: LineItemKind;
  ministryName: string | null;
  toFundName: string | null;
  active: boolean;
};

export type AccountSheetRow = { name: string; kind: 'CASH' | 'REGULAR'; active: boolean; balance: Cents };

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

export type OutflowSheetRow = { fundName: string; date: string; concept: string; amount: Cents; recordedAt: Date; recordedBy: string };

export type AuditSheetRow = {
  at: Date;
  who: { name: string; role: 'TREASURER' | 'PASTOR' | null };
  label: { badge: string };
  what: string;
  changes: readonly Change[];
  reversal: readonly Change[] | null;
};

const NO_CELLS = (): Cell[] => [];

export const ledgerCells: (row: LedgerRow) => Cell[] = NO_CELLS;
export const memberCells: (member: MemberSheetRow) => Cell[] = NO_CELLS;
export const fundCells: (fund: FundSheetRow) => Cell[] = NO_CELLS;
export const ministryCells: (ministry: MinistrySheetRow) => Cell[] = NO_CELLS;
export const lineItemCells: (item: LineItemSheetRow) => Cell[] = NO_CELLS;
export const accountCells: (account: AccountSheetRow) => Cell[] = NO_CELLS;
export const reconciliationCells: (item: ReconciliationSheetRow) => Cell[] = NO_CELLS;
export const outflowCells: (outflow: OutflowSheetRow) => Cell[] = NO_CELLS;
export const auditCells: (row: AuditSheetRow) => Cell[] = NO_CELLS;

export const changesText = (changes: readonly Change[]): string => (changes ? '' : '');
