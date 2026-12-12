import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveLooseCashAction } from './actions';
import { LooseCash } from './loose-cash';

vi.mock('./actions', () => ({ saveLooseCashAction: vi.fn(), deleteLooseCashAction: vi.fn() }));

afterEach(cleanup);

const UNSURE = 'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';
const line = { id: 'e1', date: '2026-11-30', concept: 'Ofrenda inventada', amount: 500_000n } as unknown as Parameters<typeof LooseCash>[0]['lines'][number];

const show = (onSaved: () => void = () => {}) =>
  render(<LooseCash reconciliationId="r1" lines={[line]} canWrite reloading={{ status: 'ready', retry: () => {} }} onSaved={onSaved} />);
const amount = () => screen.getByLabelText<HTMLInputElement>('Monto');

describe('la ofrenda sin conexión (issue 281)', () => {
  it.each([
    ['al anotarla', null, 'Guardar ofrenda'],
    ['al corregirla', 'Corregir Ofrenda inventada', 'Guardar cambios'],
  ])('%s dice que no sabe si se guardó y conserva lo escrito', async (_, edit, submit) => {
    vi.mocked(saveLooseCashAction).mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    if (edit) fireEvent.click(screen.getByRole('button', { name: edit }));
    fireEvent.change(amount(), { target: { value: '7000' } });

    fireEvent.click(screen.getByRole('button', { name: submit }));

    expect((await screen.findByRole('alert')).textContent).toBe(UNSURE);
    expect(amount().value).toBe('7.000');
  });
});

describe('repetir la ofrenda (issue 301)', () => {
  it('manda el mismo identificador mientras no haya respuesta', async () => {
    vi.mocked(saveLooseCashAction).mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    fireEvent.change(amount(), { target: { value: '7000' } });

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar ofrenda' }));
      await vi.waitFor(() => expect(saveLooseCashAction).toHaveBeenCalledTimes(attempt));
      await screen.findByRole('button', { name: 'Guardar ofrenda' });
    }

    const [first, second] = vi.mocked(saveLooseCashAction).mock.calls.map(([, data]) => data.get('submissionId'));
    expect([first, second]).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), first]);
  });
});

describe('la ofrenda que ya había quedado (issue 301)', () => {
  it('lo dice y vuelve a pedir el conteo', async () => {
    vi.mocked(saveLooseCashAction).mockReset().mockResolvedValue({ error: 'El envío anterior sí quedó guardado.', done: 0, earlier: true });
    const onSaved = vi.fn();
    show(onSaved);

    fireEvent.click(screen.getByRole('button', { name: 'Guardar ofrenda' }));

    await screen.findByRole('alert');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
