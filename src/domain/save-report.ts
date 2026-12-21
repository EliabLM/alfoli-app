export const FORM_NAMES = [
  'income',
  'expense',
  'account-transfer',
  'entry-edit',
  'entry-delete',
  'entry-reversal',
  'counted-cash',
  'real-money',
  'opening-balances',
  'reconciliation-open',
  'reconciliation-title',
  'reconciliation-close',
  'reconciliation-delete',
  'fund-create',
  'fund-rename',
  'fund-change',
  'distribution',
  'outflow',
  'outflow-delete',
  'account-create',
  'account-rename',
  'account-change',
  'member-new',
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
  'profile-name',
  'profile-password',
  'church-details',
  'church-signup',
  'first-steps-close',
  'password-reset-request',
  'password-reset',
] as const;

export type FormName = (typeof FORM_NAMES)[number];

export const OUTCOMES = ['failed', 'expired', 'unshown'] as const;

export type Outcome = (typeof OUTCOMES)[number];

export type SaveReport = { at: string; form: FormName; ms: number; outcome: Outcome };

export const MAX_REPORTS = 20;

export const MAX_MS = 24 * 60 * 60 * 1000;

const FIELDS = 'at,form,ms,outcome';

type AnyReport = Omit<SaveReport, 'form'> & { form: string };

function isReport(value: unknown): value is AnyReport {
  if (typeof value !== 'object' || value === null || Object.keys(value).sort().join() !== FIELDS) return false;
  const { at, form, ms, outcome } = value as Record<keyof SaveReport, unknown>;
  return (
    typeof at === 'string' &&
    !Number.isNaN(Date.parse(at)) &&
    new Date(at).toISOString() === at &&
    typeof form === 'string' &&
    OUTCOMES.some((name) => name === outcome) &&
    Number.isInteger(ms) &&
    Number(ms) >= 0 &&
    Number(ms) <= MAX_MS
  );
}

const isKnown = (report: AnyReport): report is SaveReport => FORM_NAMES.some((name) => name === report.form);

export function parseSaveReports(value: unknown): SaveReport[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_REPORTS) return null;
  if (!value.every(isReport)) return null;
  const known = value.filter(isKnown);
  return known.length > 0 ? known : null;
}
