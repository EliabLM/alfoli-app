import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AcceptForm } from './accept-form';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('aceptar la invitación sin conexión (issue 308)', () => {
  it('dice que no pudo crear la clave y conserva lo escrito', async () => {
    render(<AcceptForm email="pastor@ejemplo.test" action={offline} />);
    type('Su nombre', 'Nombre Escrito');
    type('Cree una clave', 'clave-escrita-1');
    press('Crear clave y entrar');

    expect(await alert()).toBe('No pudimos crear su clave. Revise la conexión e intente de nuevo.');
    expect(value('Su nombre')).toBe('Nombre Escrito');
    expect(value('Cree una clave')).toBe('clave-escrita-1');
  });
});
