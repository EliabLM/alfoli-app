import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT } from './answer-limit';
import { OpenReconciliation } from './conciliacion/open-reconciliation';
import { NewMemberDialog } from './libro/new-member-dialog';
import { NameForm } from './perfil/name-form';
import { PasswordForm } from './perfil/password-form';

const silent = vi.hoisted(() => () => new Promise<never>(() => {}));
vi.mock('./miembros/actions', () => ({ createMemberAction: silent, loadMembersAction: silent }));
vi.mock('./conciliacion/actions', () => ({
  openReconciliationAction: silent,
  openOpeningBalancesAction: silent,
  closeReconciliationAction: silent,
}));
vi.mock('./perfil/actions', () => ({}));

const NO_ANSWER = 'El servidor no respondió a tiempo. El cambio pudo quedar guardado: compruébelo antes de intentarlo de nuevo.';

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('un formulario sin identificador de envío, si el servidor no responde (issue 338)', () => {
  it('crear un miembro: lo dice, devuelve el botón y conserva el nombre', async () => {
    render(
      <NewMemberDialog typed="Marta Inventada" members={[]} onCreated={vi.fn()} onChosen={vi.fn()} onClose={vi.fn()} returnFocus={{ current: null }} />,
    );
    fireEvent.click(button('Crear miembro'));
    await wait(0);
    expect(button('Creando…').disabled).toBe(true);

    await wait(ANSWER_LIMIT);

    expect(screen.getByRole('alert').textContent).toBe(NO_ANSWER);
    expect(button('Crear miembro').disabled).toBe(false);
    expect(field('Nombre como va en el libro').value).toBe('Marta Inventada');
  });

  it('cambiar el nombre: lo dice, devuelve el botón y conserva lo escrito', async () => {
    render(<NameForm name="Lucía Vargas" action={silent} onSaved={vi.fn()} />);
    type('Su nombre', 'Lucía Inventada');
    fireEvent.click(button('Guardar nombre'));
    await wait(0);
    expect(button('Guardando…').disabled).toBe(true);

    await wait(ANSWER_LIMIT);

    expect(screen.getByRole('alert').textContent).toBe(NO_ANSWER);
    expect(button('Guardar nombre').disabled).toBe(false);
    expect(field('Su nombre').value).toBe('Lucía Inventada');
  });

  it('cambiar la clave: lo dice y devuelve el botón', async () => {
    render(<PasswordForm action={silent} onSaved={vi.fn()} />);
    type('Clave actual', 'clave-inventada-1');
    type('Clave nueva', 'clave-inventada-2');
    type('Repita la clave nueva', 'clave-inventada-2');
    fireEvent.click(button('Cambiar clave'));
    await wait(0);
    expect(button('Guardando…').disabled).toBe(true);

    await wait(ANSWER_LIMIT);

    expect(screen.getByRole('alert').textContent).toBe(NO_ANSWER);
    expect(button('Cambiar clave').disabled).toBe(false);
  });

  it('abrir la conciliación: lo dice y devuelve el botón', async () => {
    render(<OpenReconciliation />);
    fireEvent.click(button('Abrir conciliación'));
    fireEvent.click(button('Abrir'));
    await wait(0);
    expect(button('Abriendo…').disabled).toBe(true);

    await wait(ANSWER_LIMIT);

    expect(screen.getByRole('alert').textContent).toBe(NO_ANSWER);
    expect(button('Abrir').disabled).toBe(false);
  });
});
