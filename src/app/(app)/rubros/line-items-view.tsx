'use client';

import type { CatalogItem } from '@/domain/catalog';
import type { Fund } from '@/domain/funds';
import type { LineItem } from '@/domain/line-items';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type LineItemActions = { create: Action; update: Action; change: Action };

/** The catalog of line items. Not built yet. */
export function LineItemsView(_props: {
  items: LineItem[];
  funds: Fund[];
  ministries: CatalogItem[];
  canWrite: boolean;
  actions: LineItemActions;
}) {
  return null;
}
