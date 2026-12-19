'use server';

import type { PrintOutcome } from '../print-outcome';

export async function printLedgerAction(query: string): Promise<PrintOutcome> {
  void query;
  throw new Error('Sin hacer');
}
