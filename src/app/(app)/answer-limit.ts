export const REQUEST_LIMIT = 15_000;

export const ANSWER_LIMIT = 20_000;

export class NoAnswerError extends Error {}

export function inTime<T>(ask: () => Promise<T>, onLate?: (answer: T) => void): Promise<T> {
  void onLate;
  return ask();
}
