import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RESET_REQUESTED } from '@/domain/password-reset';
import { INITIAL_FORM_STATE, type FormState } from '../(app)/form-state';
import { RequestForm, type RequestFormProps } from './request-form';

const resolving = (state: FormState) => vi.fn<RequestFormProps['action']>().mockResolvedValue(state);

function ask(action: RequestFormProps['action'], email = 'ana@ejemplo.test') {
  render(<RequestForm action={action} />);
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar el enlace' }));
}

afterEach(cleanup);

describe('the page to ask for the link', () => {
  it('asks for the email and offers to go back to the sign-in', () => {
    render(<RequestForm action={resolving(INITIAL_FORM_STATE)} />);

    expect(screen.getByRole('heading', { name: '¿Olvidó su clave?' })).toBeTruthy();
    expect(screen.getByLabelText('Correo').getAttribute('type')).toBe('email');
    expect(screen.getByRole('link', { name: 'Volver al ingreso' }).getAttribute('href')).toBe('/login');
  });

  it('sends the email and answers the same whatever the account', async () => {
    const action = resolving({ error: null, done: 1 });

    ask(action);

    expect((await screen.findByRole('status')).textContent).toContain(RESET_REQUESTED);
    expect(String(action.mock.calls[0][1].get('email'))).toBe('ana@ejemplo.test');
    expect(screen.queryByRole('button', { name: 'Enviar el enlace' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver al ingreso' })).toBeTruthy();
  });

  it('marks the email when it is not one and keeps what was written', async () => {
    const error = 'Revise el correo: le falta algo, como la @ o el final (.com, .co).';

    ask(resolving({ error, done: 0, fields: { email: error } }), 'ana@ejemplo');

    await waitFor(() => expect(screen.getByLabelText('Correo').getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByText(error)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Correo').value).toBe('ana@ejemplo');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
