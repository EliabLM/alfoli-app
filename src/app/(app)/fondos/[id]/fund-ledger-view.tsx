'use client';

import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { Cents } from '@/domain/money';
import type { FormState } from '../../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
/** record and edit take the form of an outflow (edit carries `outflowId`); remove takes `outflowId`. */
export type OutflowActions = { record: Action; edit: Action; remove: Action };

export type FundLedgerViewProps = {
  fund: { id: string; name: string };
  rows: FundLedgerRow[];
  balance: Cents;
  negative: boolean;
  canWrite: boolean;
  /** YYYY-MM-DD in the church's time zone: the date a new or repeated outflow starts with. */
  today: string;
  actions: OutflowActions;
};

export function FundLedgerView(_props: FundLedgerViewProps) {
  return null;
}
