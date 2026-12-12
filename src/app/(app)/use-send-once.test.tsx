import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
