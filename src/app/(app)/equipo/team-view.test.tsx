import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormState } from '../form-state';
import { TeamView } from './team-view';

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

function renderView() {
  let done = 0;
  const accept = async (): Promise<FormState> => ({ error: null, done: ++done, link: '/invitacion/inventada' });
  const view = () => <TeamView rows={[ROW]} canWrite actions={{ invite: accept, resend: accept }} />;
  const { rerender } = render(view());
  return () => rerender(view());
}

const sheet = () => screen.queryByRole('dialog', { name: 'Invitación lista' });
const press = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]);

afterEach(cleanup);

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it.each([
    [
      'invitar a un pastor',
      () => {
        press('Invitar a un pastor');
        fireEvent.change(screen.getByLabelText('Correo del pastor'), { target: { value: 'pastor@ejemplo.test' } });
        press('Crear invitación');
      },
    ],
    ['enviar otra vez', () => press('Enviar otra vez')],
  ])('%s muestra el enlace una vez por invitación aceptada', async (_, send) => {
    const redraw = renderView();

    for (const attempt of [1, 2]) {
      send();
      await screen.findByRole('dialog', { name: 'Invitación lista' });
      press('Listo');
      redraw();
      expect([attempt, sheet()]).toEqual([attempt, null]);
    }
  });
});
