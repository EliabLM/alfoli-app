import type { Unsent, UnsentAnswer } from '@/domain/unsent';

const UNSENT_ROUTE = '/api/sin-enviar';

function isAnswer(value: unknown): value is UnsentAnswer {
  if (typeof value !== 'object' || value === null) return false;
  const answer = value as Record<string, unknown>;
  if (answer.sent === true) return typeof answer.entryId === 'string';
  return answer.sent === false && Array.isArray(answer.errors) && answer.errors.every((error) => typeof error === 'string');
}

export async function sendUnsent(item: Unsent, owner: string): Promise<UnsentAnswer> {
  const response = await fetch(UNSENT_ROUTE, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ item: { kind: item.kind, submissionId: item.submissionId, deviceAt: item.deviceAt, appVersion: item.appVersion, input: item.input }, owner }),
  });
  if (!response.ok) throw new Error(`The server did not take the item: ${response.status}`);
  const answer: unknown = await response.json();
  if (!isAnswer(answer)) throw new Error('The server answered something this version does not know.');
  return answer.sent && answer.overwritten ? { ...answer, overwritten: { ...answer.overwritten, changedAt: new Date(answer.overwritten.changedAt) } } : answer;
}
