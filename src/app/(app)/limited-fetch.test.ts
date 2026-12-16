import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoAnswerError, REQUEST_LIMIT } from './answer-limit';
import { limitActions } from './limited-fetch';

const ACTION = { method: 'POST', headers: { 'next-action': 'abc' } };

function server(body?: (signal: AbortSignal) => ReadableStream<Uint8Array>, headers: Record<string, string> = {}) {
  const signals: (AbortSignal | null | undefined)[] = [];
  const ask = limitActions(async (_input, init) => {
    signals.push(init?.signal);
    if (body) return new Response(body(init?.signal ?? new AbortController().signal), { headers });
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });
  });
  return { ask, signals };
}

const stalled = (signal: AbortSignal) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('0:{}'));
      signal.addEventListener('abort', () => controller.error(signal.reason));
    },
  });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('una petición de guardado que no termina (issue 338)', () => {
  it('se corta al cumplirse el límite, para que la siguiente pueda salir', async () => {
    const outcome = vi.fn();
    server().ask('/libro', ACTION).catch(outcome);

    await vi.advanceTimersByTimeAsync(REQUEST_LIMIT - 1);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(outcome.mock.calls[0]?.[0]).toBeInstanceOf(NoAnswerError);
  });

  it('se corta también si la respuesta empezó y se quedó a medias', async () => {
    const outcome = vi.fn();
    const answer = await server(stalled, { 'x-action-revalidated': '[[],0,0]' }).ask('/libro', ACTION);
    answer.text().catch(outcome);

    await vi.advanceTimersByTimeAsync(REQUEST_LIMIT);

    expect(outcome.mock.calls[0]?.[0]).toBeInstanceOf(NoAnswerError);
  });

  it('la que además trae la página no se corta al dibujarla, porque el resultado ya llegó', async () => {
    const outcome = vi.fn();
    const answer = await server(stalled, { 'x-action-revalidated': '[[],0,1]' }).ask('/libro', ACTION);
    answer.text().catch(outcome);

    await vi.advanceTimersByTimeAsync(REQUEST_LIMIT * 2);

    expect(outcome).not.toHaveBeenCalled();
  });

  it('las demás peticiones quedan como estaban', async () => {
    const { ask, signals } = server(stalled);

    await ask('/libro', { headers: { RSC: '1' } });
    await ask('/libro');

    expect(signals).toEqual([undefined, undefined]);
  });
});
