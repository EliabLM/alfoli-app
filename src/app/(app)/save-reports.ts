import type { FormName, Outcome } from '@/domain/save-report';

export const REPORTS_KEY = 'alfoli-save-reports';

export function noteSave(form: FormName, startedAt: number, outcome: Outcome): void {
  void [form, startedAt, outcome];
}

export async function sendReports(): Promise<void> {}
