import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT, inTime, NoAnswerError } from './answer-limit';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('esperar una respuesta con límite (issue 338)', () => {
  it('entrega la respuesta que llega a tiempo, sin avisar que llegó tarde', async () => {
    const onLate = vi.fn();

    expect(await inTime(async () => 'guardado', onLate)).toBe('guardado');

    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);
    expect(onLate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('entrega el fallo que llega a tiempo', async () => {
    const failure = new TypeError('Failed to fetch');

    await expect(inTime(async () => Promise.reject(failure))).rejects.toBe(failure);
  });

  it('sin respuesta, deja de esperar al cumplirse el límite', async () => {
    const outcome = vi.fn();
    inTime(() => new Promise(() => {})).catch(outcome);

    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT - 1);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(outcome.mock.calls[0]?.[0]).toBeInstanceOf(NoAnswerError);
  });

  it('entrega aparte la respuesta que llega después del límite', async () => {
    const onLate = vi.fn();
    let answer: (text: string) => void = () => {};
    inTime(() => new Promise<string>((resolve) => (answer = resolve)), onLate).catch(() => {});
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    answer('guardado');
    await vi.advanceTimersByTimeAsync(0);

    expect(onLate).toHaveBeenCalledExactlyOnceWith('guardado');
  });
});
