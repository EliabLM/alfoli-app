'use server';

import type { PrintOutcome } from '../print-outcome';

export async function printMembersAction(query: string): Promise<PrintOutcome> {
  return { state: 'error', message: query };
}
