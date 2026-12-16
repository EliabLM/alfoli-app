import type { SaveReport } from '@/domain/save-report';

export const MAX_BODY = 4096;

export const SENDS_PER_WINDOW = 6;

export const WINDOW = 10 * 60 * 1000;

const sends = new Map<string, number[]>();

export function maySendReports(userId: string): boolean {
  const since = Date.now() - WINDOW;
  for (const [id, times] of sends) {
    if (times.every((time) => time <= since)) sends.delete(id);
  }
  const recent = (sends.get(userId) ?? []).filter((time) => time > since);
  if (recent.length >= SENDS_PER_WINDOW) return false;
  sends.set(userId, [...recent, Date.now()]);
  return true;
}

export async function readAtMost(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function logSaveReports(reports: readonly SaveReport[]): void {
  for (const { at, form, ms, outcome } of reports) {
    console.log(JSON.stringify({ event: 'save_report', at, form, ms, outcome }));
  }
}
