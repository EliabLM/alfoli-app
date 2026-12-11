/**
 * Rules of a line item (rubro) as a line of the distribution (spec 156, issue
 * 163): a payment, with its default ministry, or a transfer to a fund. Pure: no
 * database or framework.
 */

import type { CatalogItem } from './catalog';
import type { Fund, Rejection } from './funds';

export type LineItemType = 'PAYMENT' | 'TRANSFER';

/** All but REGULAR are the fixed ones: found by kind, never by name. */
export type LineItemKind = 'REGULAR' | 'TITHE_OF_TITHES' | 'PAYROLL' | 'OTHER_EXPENSES';

export type LineItem = Omit<CatalogItem, 'kind'> & {
  kind: LineItemKind;
  type: LineItemType;
  /** The default ministry: only a payment has one. */
  ministryId: string | null;
  /** The fund of destination: only a transfer has one. */
  toFundId: string | null;
};

export type NewLineItem = Omit<LineItem, 'id' | 'protected'>;

/** What the treasurer says of a line item; what is left out stays as it was. */
export type LineItemInput = { name: string; type?: LineItemType; ministryId?: string; toFundId?: string };

/** The funds and ministries of the church, where a line item points. */
export type LineItemTargets = { funds: readonly Fund[]; ministries: readonly CatalogItem[] };

export type NewLineItemResult = { ok: true; item: NewLineItem } | Rejection;
export type LineItemEditResult = { ok: true; before: LineItem; after: LineItem } | Rejection;

const PENDING: Rejection = { ok: false, errors: ['Pendiente.'] };

export function planNewLineItem(_items: readonly LineItem[], _input: LineItemInput, _targets: LineItemTargets): NewLineItemResult {
  return PENDING;
}

export function planLineItemEdit(
  _items: readonly LineItem[],
  _id: string,
  _input: LineItemInput,
  _targets: LineItemTargets,
): LineItemEditResult {
  return PENDING;
}

export function destinationFunds(_funds: readonly Fund[]): Fund[] {
  return [];
}

export function byCatalogOrder(_a: LineItem, _b: LineItem): number {
  return 0;
}
