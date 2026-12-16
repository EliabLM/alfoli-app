import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { limitActions } from './limited-fetch';
import { PAGE_LIMIT, pageComing, pageShown, untilPageShown } from './page-arrival';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  pageShown();
  vi.useRealTimers();
});

async function waiting() {
  const outcome = vi.fn();
  void untilPageShown().then(outcome);
  await vi.advanceTimersByTimeAsync(0);
  return outcome;
}

describe('la página que viene con una respuesta (issue 338)', () => {
  it('sin página en camino no hay nada que esperar', async () => {
    expect(await untilPageShown()).toBe(true);
  });

  it('espera a que React la muestre', async () => {
    pageComing();
    const outcome = await waiting();
    expect(outcome).not.toHaveBeenCalled();

    pageShown();
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toHaveBeenCalledExactlyOnceWith(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('no espera más que el límite, y dice que no se mostró', async () => {
    pageComing();
    const outcome = await waiting();

    await vi.advanceTimersByTimeAsync(PAGE_LIMIT);

    expect(outcome).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each([
    ['trae la página', '[[],0,1]', false],
    ['trae solo el resultado', '[[],0,0]', true],
  ])('una respuesta que %s', async (_, revalidated, ready) => {
    const ask = limitActions(async () => new Response('0:{}', { headers: { 'x-action-revalidated': revalidated } }));

    await ask('/libro', { headers: { 'next-action': 'abc' } });

    expect((await waiting()).mock.calls.length > 0).toBe(ready);
  });
});
