import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT } from './answer-limit';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { UNSURE_IF_SAVED } from './or-offline';
import { useSendOnce } from './use-send-once';

const SAVED: FormState = { error: null, done: 1 };
const REFUSED: FormState = { error: 'Revise el monto.', done: 0 };

function sender(...answers: (FormState | Error)[]) {
  const ids: string[] = [];
  const send = vi.fn(async (_state: FormState, form: FormData) => {
    ids.push(String(form.get('submissionId') ?? ''));
    const answer = answers[ids.length - 1] ?? SAVED;
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const { result } = renderHook(() => useSendOnce(send));
  return { ids, submit: () => result.current(INITIAL_FORM_STATE, new FormData()) };
}

describe('el identificador del envío (issue 301)', () => {
  it('se conserva mientras no haya respuesta', async () => {
    const lost = new TypeError('Failed to fetch');
    const { ids, submit } = sender(lost, lost);

    expect(await submit()).toEqual({ error: UNSURE_IF_SAVED, done: 0, offline: true });
    await submit();
    await submit();

    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(ids).size).toBe(1);
  });

  it.each([
    ['al guardar', SAVED],
    ['al recibir un rechazo', REFUSED],
  ])('cambia %s', async (_, answer) => {
    const { ids, submit } = sender(answer);

    await submit();
    await submit();

    expect(ids[0]).not.toBe(ids[1]);
    expect(ids[1]).not.toBe('');
  });
});

describe('cuando el envío anterior sí había quedado (issue 301)', () => {
  it.each([
    ['avisa a la pantalla', { ...REFUSED, earlier: true }, 1],
    ['no la avisa en otro rechazo', REFUSED, 0],
  ])('%s', async (_, answer, times) => {
    const onEarlier = vi.fn();
    const { result } = renderHook(() => useSendOnce(async () => answer, onEarlier));

    await result.current(INITIAL_FORM_STATE, new FormData());

    expect(onEarlier).toHaveBeenCalledTimes(times);
  });
});

describe('un envío que venció sin respuesta (issue 338)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function slow() {
    vi.useFakeTimers();
    const ids: string[] = [];
    const answers: ((state: FormState) => void)[] = [];
    const onEarlier = vi.fn();
    const { result } = renderHook(() =>
      useSendOnce((_state, form) => {
        ids.push(String(form.get('submissionId')));
        return new Promise((resolve) => answers.push(resolve));
      }, onEarlier),
    );
    return { ids, answers, onEarlier, submit: () => result.current(INITIAL_FORM_STATE, new FormData()) };
  }

  it('avisa, y el reintento lleva el mismo identificador', async () => {
    const { ids, submit } = slow();
    const first = submit();
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect(await first).toEqual({ error: UNSURE_IF_SAVED, done: 0, offline: true, expired: true });
    void submit();

    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it.each([
    ['se guardó', SAVED, 1],
    ['se rechazó', REFUSED, 0],
  ])('si la respuesta llega tarde y %s, el reintento conserva el identificador', async (_, answer, reloads) => {
    const { ids, answers, onEarlier, submit } = slow();
    void submit();
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    answers[0](answer);
    await vi.advanceTimersByTimeAsync(0);
    void submit();

    expect(ids[1]).toBe(ids[0]);
    expect(onEarlier).toHaveBeenCalledTimes(reloads);
  });

  it('la respuesta tardía no suelta el identificador del reintento en curso', async () => {
    const { ids, answers, submit } = slow();
    void submit();
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);
    void submit();

    answers[0](SAVED);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);
    void submit();
    expect(new Set(ids).size).toBe(1);

    answers[2](SAVED);
    await vi.advanceTimersByTimeAsync(0);
    void submit();
    expect(ids[3]).not.toBe(ids[0]);
  });
});

describe('un envío sin respuesta que se guarda como Sin enviar (issue 441)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const KEPT: FormState = { error: null, done: 5, unsent: true };

  function withKeep(keep: (state: FormState, form: FormData) => Promise<FormState>) {
    vi.useFakeTimers();
    const ids: string[] = [];
    const { result } = renderHook(() =>
      useSendOnce(
        (_state, form) => {
          ids.push(String(form.get('submissionId')));
          return new Promise(() => undefined);
        },
        undefined,
        keep,
      ),
    );
    return { ids, submit: () => result.current(INITIAL_FORM_STATE, new FormData()) };
  }

  it('lo guarda con el mismo identificador y el siguiente envío lleva otro', async () => {
    const kept: string[] = [];
    const { ids, submit } = withKeep(async (_state, form) => {
      kept.push(String(form.get('submissionId')));
      return KEPT;
    });

    const first = submit();
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect(await first).toEqual(KEPT);
    expect(kept).toEqual([ids[0]]);
    void submit();
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('si no se pudo guardar en el dispositivo, queda el aviso y el mismo identificador', async () => {
    const { ids, submit } = withKeep(async () => ({ error: 'No se pudo guardar en este dispositivo.', done: 0 }));

    const first = submit();
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect(await first).toEqual({ error: UNSURE_IF_SAVED, done: 0, offline: true, expired: true });
    void submit();
    expect(ids[1]).toBe(ids[0]);
  });
});
