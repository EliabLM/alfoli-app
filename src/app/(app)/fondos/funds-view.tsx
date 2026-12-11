'use client';

import type { FundsOverview } from '@/domain/fund-ledger';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type FundActions = { create: Action; rename: Action; change: Action; load: () => Promise<FundsOverview> };

export function FundsView(_props: { overview: FundsOverview; canWrite: boolean; actions: FundActions }) {
  return null;
}
