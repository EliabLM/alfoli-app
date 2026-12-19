'use server';

import type { PrintOutcome } from '../../print-outcome';

export async function printFundLedgerAction(fundId: string, query: string): Promise<PrintOutcome> {
  return { state: 'error', message: `Sin hacer ${fundId} ${query}` };
}
