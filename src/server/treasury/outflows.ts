import type { FundLedger, Outflow, OutflowInput } from '@/domain/fund-ledger';
import type { Fund } from '@/domain/funds';
import type { Warning } from '@/domain/warnings';
import type { Db } from '../db';

// ---------------------------------------------------------------------------
// The ledger of each set-aside fund and its outflows (Salidas), issue 170.
// ---------------------------------------------------------------------------

export type FundLedgerView = FundLedger & { fund: Fund };

export function getFundLedger(_db: Db, _userId: string, _fundId: string): Promise<FundLedgerView | null> {
  throw new Error('not implemented');
}

export function recordOutflow(_db: Db, _userId: string, _fundId: string, _input: OutflowInput): Promise<Outflow & { warnings: Warning[] }> {
  throw new Error('not implemented');
}

export function editOutflow(_db: Db, _userId: string, _outflowId: string, _input: OutflowInput): Promise<Outflow & { warnings: Warning[] }> {
  throw new Error('not implemented');
}

export function deleteOutflow(_db: Db, _userId: string, _outflowId: string): Promise<void> {
  throw new Error('not implemented');
}
