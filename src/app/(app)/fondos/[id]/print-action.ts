'use server';

import { readFundFilters } from '@/domain/fund-ledger-filters';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { NotFoundError } from '@/server/download';
import { printFundLedger } from '@/server/table-download';
import { NotAllowedError } from '@/server/treasury/context';
import { FILE_FAILED } from '../../file-request';
import type { PrintOutcome } from '../../print-outcome';

export async function printFundLedgerAction(fundId: string, query: string): Promise<PrintOutcome> {
  const { user } = await requireAppAccess();
  try {
    const result = await printFundLedger(getDb(), user.id, fundId, readFundFilters(new URLSearchParams(query)));
    return result.ok ? { state: 'ready', sheet: result.sheet } : { state: 'limit', message: result.error };
  } catch (error) {
    if (error instanceof NotAllowedError || error instanceof NotFoundError) return { state: 'error', message: error.message };
    console.error('print_failed', error);
    return { state: 'error', message: FILE_FAILED };
  }
}
