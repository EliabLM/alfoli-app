import type { FundsOverview } from '@/domain/fund-ledger';
import type { Db } from '../db';
import { inChurchOf } from './context';

/** The screen Fondos (issue 172). */
export function getFundsOverview(db: Db, userId: string): Promise<FundsOverview> {
  return inChurchOf(db, userId, async () => ({ funds: [], inactive: [], total: 0n }));
}
