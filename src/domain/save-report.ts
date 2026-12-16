export const FORM_NAMES = [
  'income',
  'expense',
  'account-transfer',
  'entry-edit',
  'entry-delete',
  'entry-reversal',
  'envelope',
  'loose-cash',
  'loose-cash-delete',
  'count-transfer',
  'counted-cash',
  'real-money',
  'opening-balances',
  'reconciliation-open',
  'reconciliation-close',
  'fund-create',
  'fund-rename',
  'fund-change',
  'outflow',
  'outflow-delete',
  'account-create',
  'account-rename',
  'account-change',
  'member-save',
  'member-change',
  'line-item-save',
  'line-item-change',
  'catalog-create',
  'catalog-rename',
  'catalog-change',
  'invitation-create',
  'invitation-resend',
  'invitation-accept',
  'privacy-accept',
] as const;

export type FormName = (typeof FORM_NAMES)[number];

export const OUTCOMES = ['failed', 'expired', 'unshown'] as const;

export type Outcome = (typeof OUTCOMES)[number];

export type SaveReport = { at: string; form: FormName; ms: number; outcome: Outcome };

export const MAX_REPORTS = 20;

export function parseSaveReports(value: unknown): SaveReport[] | null {
  return value === undefined ? [] : null;
}
