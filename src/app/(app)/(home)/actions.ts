'use server';

import { getDb } from '@/server/db';
import { closeFirstSteps } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

export async function closeFirstStepsAction(): Promise<FormState> {
  return runTreasuryAction('/', async (userId) => {
    await closeFirstSteps(getDb(), userId);
  });
}
