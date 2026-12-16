import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renameReconciliationAction } from './actions';
import { ReconciliationTitle } from './reconciliation-title';

vi.mock('./actions', () => ({ renameReconciliationAction: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.mocked(renameReconciliationAction).mockReset();
});

const title = 'Quincena del 15-dic-2026';

function show(editable = true) {
  const onSaved = vi.fn();
  render(<ReconciliationTitle reconciliationId="r-1" title={title} editable={editable} onSaved={onSaved} />);
  return onSaved;
}

function edit() {
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar título' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cambiar título' }));
  return { dialog, field: dialog.getByLabelText<HTMLInputElement>('Título') };
}

describe('el título en el encabezado de la conciliación abierta (issue 332)', () => {
  it('se lee como encabezado', () => {
    show();

    expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy();
  });

  it('sin poder cambiarlo, no hay botón', () => {
    show(false);

    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('se edita a partir del que tiene, y manda la conciliación con lo escrito', async () => {
    vi.mocked(renameReconciliationAction).mockResolvedValue({ error: null, done: 1 });
    show();
    const { dialog, field } = edit();
    expect(field.value).toBe(title);

    fireEvent.change(field, { target: { value: 'Reunión inventada' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(renameReconciliationAction).toHaveBeenCalledTimes(1));
    const form = vi.mocked(renameReconciliationAction).mock.calls[0]![1];
    expect([form.get('reconciliationId'), form.get('title')]).toEqual(['r-1', 'Reunión inventada']);
  });

  it('al guardarse, se cierra y avisa para volver a pedir los datos', async () => {
    vi.mocked(renameReconciliationAction).mockResolvedValue({ error: null, done: 1 });
    const onSaved = show();
    const { dialog } = edit();

    fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('si se cerró mientras lo escribía, lo dice y conserva lo escrito', async () => {
    vi.mocked(renameReconciliationAction).mockResolvedValue({ error: 'La conciliación ya está cerrada: no se reabre.', done: 0 });
    const onSaved = show();
    const { dialog, field } = edit();

    fireEvent.change(field, { target: { value: 'Tarde' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));

    expect((await dialog.findByRole('alert')).textContent).toBe('La conciliación ya está cerrada: no se reabre.');
    expect(field.value).toBe('Tarde');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('sin conexión dice que no se guardó', async () => {
    vi.mocked(renameReconciliationAction).mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    const { dialog } = edit();

    fireEvent.click(dialog.getByRole('button', { name: 'Guardar' }));

    expect((await dialog.findByRole('alert')).textContent).toBe('No se guardó. Revise la conexión e intente de nuevo.');
  });

  it('cancelar no manda nada, y al volver parte otra vez del título guardado', async () => {
    show();
    let { dialog, field } = edit();
    fireEvent.change(field, { target: { value: 'A medias' } });

    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    ({ dialog, field } = edit());
    expect(field.value).toBe(title);
    expect(renameReconciliationAction).not.toHaveBeenCalled();
  });
});
