import { unstable_rethrow } from 'next/navigation';
import { MAX_MS, MAX_REPORTS, parseSaveReports, type FormName, type Outcome, type SaveReport } from '@/domain/save-report';
import { inTime, NoAnswerError } from './answer-limit';

export const REPORTS_KEY = 'alfoli-save-reports';

const SEND_LIMIT = 10_000;

let sending = false;

function keep(reports: SaveReport[]): void {
  try {
    if (reports.length > 0) localStorage.setItem(REPORTS_KEY, JSON.stringify(reports.slice(-MAX_REPORTS)));
    else localStorage.removeItem(REPORTS_KEY);
  } catch {
    return;
  }
}

function keptReports(): SaveReport[] {
  try {
    const text = localStorage.getItem(REPORTS_KEY);
    if (text === null) return [];
    const reports = parseSaveReports(JSON.parse(text));
    if (reports) return reports;
  } catch {}
  keep([]);
  return [];
}

export function noteSave(form: FormName, startedAt: number, outcome: Outcome, endedAt = Date.now()): void {
  const ms = Math.min(MAX_MS, Math.max(0, endedAt - startedAt));
  keep([...keptReports(), { at: new Date(startedAt).toISOString(), form, ms, outcome }]);
}

export async function sendReports(): Promise<void> {
  const reports = keptReports();
  if (sending || reports.length === 0) return;
  sending = true;
  try {
    const answer = await fetch('/api/save-reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(reports),
      signal: AbortSignal.timeout(SEND_LIMIT),
    });
    const sent = new Set(reports.map((report) => JSON.stringify(report)));
    if (answer.ok || answer.status === 400) keep(keptReports().filter((report) => !sent.has(JSON.stringify(report))));
  } catch {
    return;
  } finally {
    sending = false;
  }
}

export async function reported<T>(form: FormName, ask: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    return await inTime(ask);
  } catch (error) {
    unstable_rethrow(error);
    noteSave(form, startedAt, error instanceof NoAnswerError ? 'expired' : 'failed');
    throw error;
  }
}
