import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcceptForm } from './accept-form';
import { acceptPrivacyNoticeAction } from './actions';

vi.mock('./actions', () => ({ acceptPrivacyNoticeAction: vi.fn() }));

const alert = async () => (await screen.findByRole('alert')).textContent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('aceptar el aviso de privacidad sin conexión (issue 302)', () => {
  it('dice que no se guardó y deja la casilla marcada', async () => {
    vi.mocked(acceptPrivacyNoticeAction).mockRejectedValue(new TypeError('Failed to fetch'));
    render(<AcceptForm />);
    fireEvent.click(screen.getByRole('checkbox'));
    press('Aceptar y continuar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(true);
  });
});
