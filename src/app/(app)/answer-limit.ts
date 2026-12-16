export const REQUEST_LIMIT = 15_000;

export const ANSWER_LIMIT = 20_000;

export class NoAnswerError extends Error {}

export function inTime<T>(ask: () => Promise<T>, onLate?: (answer: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      reject(new NoAnswerError());
    }, ANSWER_LIMIT);
    ask().then(
      (answer) => {
        clearTimeout(timer);
        if (late) onLate?.(answer);
        else resolve(answer);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
