import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openReconciliationAction } from './actions';
import { OpenReconciliation } from './open-reconciliation';

vi.mock('./actions', () => ({ openReconciliationAction: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(openReconciliationAction).mockReset();
});

function ask(now = '2026-12-16T20:00:00Z') {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
  render(<OpenReconciliation />);
  fireEvent.click(screen.getByRole('button', { name: 'Abrir conciliación' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Abrir conciliación' }));
  return { dialog, field: dialog.getByLabelText<HTMLInputElement>('Título') };
}

const sentTitle = () => (vi.mocked(openReconciliationAction).mock.calls[0]![1] as FormData).get('title');

describe('abrir la conciliación con su título (issue 332)', () => {
  it.each([
    ['2026-12-16T20:00:00Z', 'Quincena del 15-dic-2026'],
    ['2027-01-04T20:00:00Z', 'Quincena del 31-dic-2026'],
  ])('el %s propone «%s», ya escrita', (now, proposal) => {
    expect(ask(now).field.value).toBe(proposal);
  });

  it('tiene el cursor en el título, con la propuesta seleccionada, para que baste Enter', async () => {
    const { field } = ask();

    await waitFor(() => expect(document.activeElement).toBe(field));
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
    expect(field.form).not.toBeNull();
  });

  it('no abre nada hasta confirmar', () => {
    ask();

    expect(openReconciliationAction).not.toHaveBeenCalled();
  });

  it.each(['Reunión inventada', '   '])('manda «%s» tal cual, para que decida el dominio', async (typed) => {
    vi.mocked(openReconciliationAction).mockResolvedValue({ error: null, done: 1 });
    const { field } = ask();

    fireEvent.change(field, { target: { value: typed } });
    fireEvent.submit(field.form!);

    await waitFor(() => expect(openReconciliationAction).toHaveBeenCalledTimes(1));
    expect(sentTitle()).toBe(typed);
  });

  it('no corta un título largo: lo conserva y muestra el rechazo', async () => {
    const long = 'x'.repeat(81);
    vi.mocked(openReconciliationAction).mockResolvedValue({ error: 'El título debe tener como máximo 80 caracteres.', done: 0 });
    const { dialog, field } = ask();

    fireEvent.change(field, { target: { value: long } });
    fireEvent.click(dialog.getByRole('button', { name: 'Abrir' }));

    expect((await dialog.findByRole('alert')).textContent).toBe('El título debe tener como máximo 80 caracteres.');
    expect(field.value).toBe(long);
    expect(field.hasAttribute('maxlength')).toBe(false);
  });

  it('sin conexión dice que no se abrió y deja el botón', async () => {
    vi.mocked(openReconciliationAction).mockRejectedValue(new TypeError('Failed to fetch'));
    const { dialog } = ask();

    fireEvent.click(dialog.getByRole('button', { name: 'Abrir' }));

    expect((await dialog.findByRole('alert')).textContent).toBe('No se abrió. Revise la conexión e intente de nuevo.');
    await waitFor(() => expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Abrir' }).disabled).toBe(false));
  });

  it('cancelar la cierra sin abrir', async () => {
    const { dialog } = ask();

    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(openReconciliationAction).not.toHaveBeenCalled();
  });
});
