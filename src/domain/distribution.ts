/**
 * The distribution (Reparto) of a reconciliation (spec 156, issue 164): what
 * the meeting decides to do with the money of the fund General. Each line is a
 * line item (a payment or a transfer to a fund) with its concept and its parts,
 * each one an account and an amount. Pure: no database or framework.
 */

import type { MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import type { Fund, Rejection } from './funds';
import type { Entry } from './ledger';
import type { LineItem } from './line-items';
import type { Cents } from './money';
import type { Reconciliation } from './reconciliation';

/** Where the money of a line goes out from, and how much. */
export type DistributionPart = { accountId: string; amount: Cents };

export type DistributionLine = {
  id: string;
  lineItemId: string;
  /** The name of the person, or what it is for; the line of the tithe of tithes has none. */
  concept: string;
  /** Only a payment has one: the ministry that spends. */
  ministryId: string | null;
  /** One here; dividing a line between accounts (issue 166) adds more. */
  parts: DistributionPart[];
};

/** What the fund General holds in one account, the money the meeting distributes. */
export type AvailableMoney = { accountId: string; name: string; available: Cents };

export type AccountLeft = AvailableMoney & { distributed: Cents; left: Cents };

export type DistributionSheet = { accounts: AccountLeft[]; available: Cents; distributed: Cents; left: Cents };

/** The catalogs of the church a line points to. */
export type DistributionCatalogs = {
  lineItems: readonly LineItem[];
  accounts: readonly MoneyAccount[];
  ministries: readonly CatalogItem[];
};

/** What the screen sends: the amounts as the treasurer typed them. */
export type DistributionLineInput = {
  id: string;
  lineItemId: string;
  concept: string;
  ministryId: string | null;
  parts: { accountId: string; amount: string }[];
};

export type DistributionPlan =
  | {
      ok: true;
      /** All the lines, in their order. */
      lines: DistributionLine[];
      added: DistributionLine[];
      changed: { before: DistributionLine; after: DistributionLine }[];
      removed: DistributionLine[];
    }
  | Rejection;

export const MAX_DISTRIBUTION_LINES = 100;

const PENDING = 'Pendiente.';

export function availableMoney(_funds: readonly Fund[], _entries: readonly Entry[], _accounts: readonly MoneyAccount[]): AvailableMoney[] {
  throw new Error(PENDING);
}

export function partAmount(_typed: string): Cents {
  throw new Error(PENDING);
}

export function distributionSheet(_available: readonly AvailableMoney[], _lines: readonly Pick<DistributionLine, 'parts'>[]): DistributionSheet {
  throw new Error(PENDING);
}

export function distributionTemplate(
  _previous: readonly DistributionLine[] | null,
  _catalogs: DistributionCatalogs,
  _newId: () => string,
): DistributionLine[] {
  throw new Error(PENDING);
}

export function planDistribution(
  _reconciliation: Pick<Reconciliation, 'status' | 'opening'> | null,
  _stored: readonly DistributionLine[],
  _input: readonly DistributionLineInput[],
  _catalogs: DistributionCatalogs,
): DistributionPlan {
  return { ok: false, errors: [PENDING] };
}

export function conceptMissing(_line: Pick<DistributionLine, 'concept' | 'parts'>, _item: Pick<LineItem, 'kind'> | undefined): boolean {
  throw new Error(PENDING);
}

export function distributionLineSnapshot(_line: DistributionLine): Record<string, unknown> {
  throw new Error(PENDING);
}
