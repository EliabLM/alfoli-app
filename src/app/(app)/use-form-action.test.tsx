import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Component, startTransition, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormState } from './form-state';
import { PAGE_LIMIT, pageComing, pageShown } from './page-arrival';
import { REPORTS_KEY } from './save-reports';
import { useFormAction } from './use-form-action';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

const SAVED: FormState = { error: null, done: 7, savedId: 'e-1' };
const REFUSED: FormState = { error: 'Revise el monto.', done: 0 };

function Form({ action, untilPage }: { action: Action; untilPage?: boolean }) {
  const [state, submit, pending] = useFormAction(action, { untilPage, form: 'income' });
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

describe('un formulario cuyo cambio se ve en la página que vuelve (issue 338)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    pageShown();
    vi.useRealTimers();
  });

  async function answered(untilPage: boolean) {
    const { action, answers } = answering();
    render(<Form action={action} untilPage={untilPage} />);
    press();
    await act(() => vi.advanceTimersByTimeAsync(0));
    pageComing();
    await act(async () => answers[0].resolve(SAVED));
  }

  it('sigue esperando hasta que la página se muestre', async () => {
    await answered(true);
    expect([button(), shown()]).toEqual(['Guardando…', 'Sin enviar']);

    await act(async () => pageShown());

    expect([button(), shown()]).toEqual(['Guardar', 'Guardado e-1']);
  });

  it('si la página no se muestra, el botón vuelve al cumplirse el límite', async () => {
    await answered(true);

    await act(() => vi.advanceTimersByTimeAsync(PAGE_LIMIT));

    expect([button(), shown()]).toEqual(['Guardar', 'Guardado e-1']);
  });

  it('los demás no la esperan', async () => {
    await answered(false);

    expect([button(), shown()]).toEqual(['Guardar', 'Guardado e-1']);
  });
});

describe('el registro de un guardado que no terminó bien (issue 338)', () => {
  const server = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
  const kept = () => JSON.parse(localStorage.getItem(REPORTS_KEY) ?? '[]');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', server);
    server.mockClear();
    localStorage.clear();
  });
  afterEach(() => {
    pageShown();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function send(after: number, ...answersInTurn: FormState[]) {
    const { action, answers } = answering();
    render(<Form action={action} />);
    for (const [index, answer] of answersInTurn.entries()) {
      press();
      await act(() => vi.advanceTimersByTimeAsync(after));
      await act(async () => answers[index].resolve(answer));
    }
  }

  it.each([
    ['venció', { error: 'No sabemos.', done: 0, offline: true, expired: true }, 'expired'],
    ['falló', { error: 'Sin conexión.', done: 0, offline: true }, 'failed'],
  ])('anota el que %s, con su duración', async (_, answer, outcome) => {
    await send(700, answer);

    expect(kept()).toMatchObject([{ form: 'income', ms: 700, outcome }]);
    expect(server).not.toHaveBeenCalled();
  });

  it.each([
    ['se guardó', SAVED],
    ['se rechazó', REFUSED],
  ])('no anota el que %s', async (_, answer) => {
    await send(700, answer);

    expect(kept()).toEqual([]);
  });

  it('anota el que llegó con una página que React no mostró', async () => {
    const { action, answers } = answering();
    render(<Form action={action} />);
    press();
    await act(() => vi.advanceTimersByTimeAsync(300));
    pageComing();
    await act(async () => answers[0].resolve(SAVED));
    expect([button(), shown()]).toEqual(['Guardar', 'Guardado e-1']);

    await act(() => vi.advanceTimersByTimeAsync(PAGE_LIMIT));

    expect(server.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toMatchObject([
      [{ form: 'income', ms: 300, outcome: 'unshown' }],
    ]);
  });

  it('lo envía cuando el servidor vuelve a contestar', async () => {
    await send(700, { error: 'Sin conexión.', done: 0, offline: true }, SAVED);
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(server).toHaveBeenCalledTimes(1);
    expect(kept()).toEqual([]);
  });
});
