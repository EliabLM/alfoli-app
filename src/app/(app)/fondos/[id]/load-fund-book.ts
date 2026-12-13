import type { FundLedgerPage } from '@/domain/fund-ledger-page';
import type { PagesRequest } from '../../use-pages';

export type FundBook = FundLedgerPage & { query: string; revision: number };

export function loadFundBook(_userId: string, _fundId: string, _request: PagesRequest): Promise<FundBook | null> {
  return Promise.resolve(null);
}
