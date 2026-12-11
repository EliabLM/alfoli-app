import type { MoneyAccount } from '@/domain/accounts';
import type { CatalogItem } from '@/domain/catalog';
import type { AvailableMoney, DistributionLine, DistributionLineInput } from '@/domain/distribution';
import type { LineItem } from '@/domain/line-items';
import type { Db } from '../db';
import { TreasuryError } from './context';

// ---------------------------------------------------------------------------
// The distribution (Reparto) of the open reconciliation (spec 156, issue 164).
// ---------------------------------------------------------------------------

/** A line item with the name of the fund it transfers to, as the lines show it. */
export type DistributionLineItem = LineItem & { toFundName: string | null };

export type OpenDistribution = {
  /** Whether the treasurer saved it; until then the lines are the template. */
  saved: boolean;
  /** The template comes from the last closed one, not from the catalog in zero. */
  fromPrevious: boolean;
  lines: DistributionLine[];
  /** What the fund General holds in each account. */
  available: AvailableMoney[];
  /** Every line item of the church, in the order of the catalog: the active ones for a new line, all of them to name the lines. */
  lineItems: DistributionLineItem[];
  ministries: CatalogItem[];
  accounts: MoneyAccount[];
};

export function saveDistribution(
  _db: Db,
  _userId: string,
  _input: { reconciliationId: string; lines: DistributionLineInput[] },
): Promise<void> {
  return Promise.reject(new TreasuryError(['Pendiente.']));
}
