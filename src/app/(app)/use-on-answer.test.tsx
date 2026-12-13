import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { useOnAccepted, useOnRefused } from './use-on-answer';

const accepted = (done: number): FormState => ({ error: null, done });
const REFUSED: FormState = { error: 'Revise el monto.', done: 0 };
const OFFLINE: FormState = { error: 'No se guardó.', done: 0, offline: true };

function watch(strict = false) {
  const first = vi.fn();
  const hook = renderHook(({ state, react }) => useOnAccepted(state, react), {
    initialProps: { state: INITIAL_FORM_STATE, react: first as () => void },
    wrapper: strict ? StrictMode : undefined,
  });
  return { first, answer: (state: FormState, react: () => void = first) => hook.rerender({ state, react }) };
}

describe('useOnAccepted (issue 269)', () => {
  it('no llama nada antes de que el servidor responda', () => {
    const { first, answer } = watch();

    answer(INITIAL_FORM_STATE);

    expect(first).not.toHaveBeenCalled();
  });

  it('llama una vez cuando el servidor acepta', () => {
    const { first, answer } = watch();

    answer(accepted(10));

    expect(first).toHaveBeenCalledTimes(1);
  });

  it('no repite la llamada al volver a dibujar con otra función', () => {
    const { first, answer } = watch();
    const second = vi.fn();
    const state = accepted(10);

    answer(state);
    answer(state, second);
    answer(accepted(10), second);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('llama la función más reciente', () => {
    const { first, answer } = watch();
    const second = vi.fn();

    answer(INITIAL_FORM_STATE, second);
    answer(accepted(10), second);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('no llama con un rechazo ni sin conexión', () => {
    const { first, answer } = watch();

    answer(REFUSED);
    answer(OFFLINE);

    expect(first).not.toHaveBeenCalled();
  });

  it('llama otra vez en un segundo guardado aceptado con los mismos datos', () => {
    const { first, answer } = watch();

    answer(accepted(10));
    answer(accepted(11));

    expect(first).toHaveBeenCalledTimes(2);
  });

  it('llama en el guardado aceptado que sigue a un rechazo', () => {
    const { first, answer } = watch();

    answer(accepted(10));
    answer(REFUSED);
    answer(accepted(11));

    expect(first).toHaveBeenCalledTimes(2);
  });

  it('llama una sola vez aunque React repita los efectos', () => {
    const { first, answer } = watch(true);

    answer(accepted(10));

    expect(first).toHaveBeenCalledTimes(1);
  });
});

function watchRefusals(strict = false) {
  const first = vi.fn();
  const hook = renderHook(({ state, react }) => useOnRefused(state, react), {
    initialProps: { state: INITIAL_FORM_STATE, react: first as () => void },
    wrapper: strict ? StrictMode : undefined,
  });
  return { first, answer: (state: FormState, react: () => void = first) => hook.rerender({ state, react }) };
}

describe('useOnRefused (issue 269)', () => {
  it('llama la función más reciente una vez cuando el servidor rechaza', () => {
    const { first, answer } = watchRefusals(true);
    const second = vi.fn();
    const state = { ...REFUSED };

    answer(state, second);
    answer(state);

    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('llama otra vez en un segundo rechazo con los mismos datos', () => {
    const { first, answer } = watchRefusals();

    answer({ ...REFUSED });
    answer({ ...REFUSED });

    expect(first).toHaveBeenCalledTimes(2);
  });

  it('no llama con un guardado aceptado ni sin conexión', () => {
    const { first, answer } = watchRefusals();

    answer(INITIAL_FORM_STATE);
    answer(accepted(10));
    answer(OFFLINE);

    expect(first).not.toHaveBeenCalled();
  });
});
