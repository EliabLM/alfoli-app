import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT, NoAnswerError } from './answer-limit';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { NO_ANSWER, NOT_DELETED, NOT_SAVED, orOffline } from './or-offline';

const SAVED: FormState = { error: null, done: 1 };
const silent = () => new Promise<FormState>(() => {});
const send = (action: ReturnType<typeof orOffline>) => action(INITIAL_FORM_STATE, new FormData());

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('un envío que no termina bien (issue 338)', () => {
  it('sin conexión, sigue diciendo que no se guardó', async () => {
    const failed = orOffline(async () => Promise.reject(new TypeError('Failed to fetch')), NOT_DELETED);

    expect(await send(failed)).toEqual({ error: NOT_DELETED, done: 0, offline: true });
  });

  it.each([
    ['dice que pudo haber quedado, sin invitar a repetirlo a ciegas', orOffline(silent, NOT_SAVED), NO_ANSWER],
    ['usa el texto propio del formulario', orOffline(silent, NOT_SAVED, 'Recargue la página.'), 'Recargue la página.'],
  ])('si el servidor no responde, %s', async (_, action, text) => {
    const outcome = vi.fn();
    void send(action).then(outcome);

    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect(outcome).toHaveBeenCalledWith({ error: text, done: 0, offline: true, expired: true });
  });

  it('una petición cortada por tardar dice lo mismo que una sin respuesta', async () => {
    const cut = orOffline(async () => Promise.reject(new NoAnswerError()));

    expect(await send(cut)).toEqual({ error: NO_ANSWER, done: 0, offline: true, expired: true });
  });

  it('la respuesta que llega tarde no cambia lo que ya se dijo', async () => {
    const outcome = vi.fn();
    const onLate = vi.fn();
    let answer: (state: FormState) => void = () => {};
    const slow = orOffline(() => new Promise((resolve) => (answer = resolve)), NOT_SAVED, NO_ANSWER, onLate);
    void send(slow).then(outcome);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    answer(SAVED);
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toHaveBeenCalledTimes(1);
    expect(onLate).toHaveBeenCalledExactlyOnceWith(SAVED);
  });
});
