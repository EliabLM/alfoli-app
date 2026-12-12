import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TeamView } from './team-view';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const ROW = {
  key: 'i-1',
  name: null,
  email: 'pastor@ejemplo.test',
  initials: 'P',
  role: 'Pastor',
  isMe: false,
  status: 'Pendiente' as const,
  since: 'Invitado hoy',
  invitationId: 'i-1',
};

const renderView = () => render(<TeamView rows={[ROW]} canWrite actions={{ invite: offline, resend: offline }} />);

afterEach(cleanup);

describe('invitar a un pastor sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el correo', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Invitar a un pastor' })[0]);
    type('Correo del pastor', 'escrito@ejemplo.test');
    press('Crear invitación');

    expect(await alert()).toBe('No se creó la invitación. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('escrito@ejemplo.test');
  });
});

describe('enviar otra vez una invitación sin conexión (issue 302)', () => {
  it('dice que no pudo crear el enlace', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Enviar otra vez' })[0]);

    expect(await alert()).toBe('No pudimos crear el enlace nuevo. Revise la conexión e intente de nuevo.');
  });
});
