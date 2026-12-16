import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Component, startTransition, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormState } from './form-state';
import { useFormAction } from './use-form-action';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

const SAVED: FormState = { error: null, done: 7, savedId: 'e-1' };
const REFUSED: FormState = { error: 'Revise el monto.', done: 0 };

function Form({ action }: { action: Action }) {
  const [state, submit, pending] = useFormAction(action);
  return (
    <form action={submit}>
      <input name="amount" defaultValue="1000" />
      <button type="submit" disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar'}
      </button>
      <p role="status">{state.error ?? (state.done ? `Guardado ${state.savedId}` : 'Sin enviar')}</p>
    </form>
  );
}

const press = () => fireEvent.click(screen.getByRole('button'));
const button = () => screen.getByRole('button').textContent;
const shown = () => screen.getByRole('status').textContent;

function answering() {
  const answers: { resolve: (state: FormState) => void; reject: (error: unknown) => void }[] = [];
  const action = vi.fn<Action>(() => new Promise((resolve, reject) => answers.push({ resolve, reject })));
  return { action, answers };
}

let freeReact = () => {};

function blockReact() {
  act(() => {
    startTransition(async () => {
      await new Promise<void>((resolve) => {
        freeReact = resolve;
      });
    });
  });
}

afterEach(async () => {
  await act(async () => freeReact());
  freeReact = () => {};
  cleanup();
});

describe('la respuesta de un formulario (issue 338)', () => {
  it.each([
    ['acepta', SAVED, 'Guardado e-1'],
    ['rechaza', REFUSED, 'Revise el monto.'],
  ])('si el servidor %s, se ve y el botón vuelve aunque React tenga otra transición sin terminar', async (_, answer, text) => {
    const { action, answers } = answering();
    render(<Form action={action} />);
    blockReact();

    press();
    await waitFor(() => expect(button()).toBe('Guardando…'));
    await act(async () => answers[0].resolve(answer));

    await waitFor(() => expect(button()).toBe('Guardar'));
    expect(shown()).toBe(text);
  });

  it('lo que lanza la acción, como una redirección, llega al límite de error', async () => {
    class Boundary extends Component<{ children: ReactNode }, { message?: string }> {
      state: { message?: string } = {};
      static getDerivedStateFromError = (error: Error) => ({ message: error.message });
      render() {
        return this.state.message ? <p>{this.state.message}</p> : this.props.children;
      }
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { action, answers } = answering();
    render(
      <Boundary>
        <Form action={action} />
      </Boundary>,
    );

    press();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await act(async () => answers[0].reject(new Error('NEXT_REDIRECT')));

    expect(await screen.findByText('NEXT_REDIRECT')).toBeTruthy();
  });
});
