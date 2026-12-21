import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FORM_STATE, type FormState } from '../../(app)/form-state';
import { NewPasswordForm, type NewPasswordFormProps } from './new-password-form';

const resolving = (state: FormState) => vi.fn<NewPasswordFormProps['action']>().mockResolvedValue(state);

function save(action: NewPasswordFormProps['action'], next = 'clave-nueva-123', repeated = next) {
  render(<NewPasswordForm token="token-de-prueba" action={action} />);
  fireEvent.change(screen.getByLabelText('Clave nueva'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Repita la clave nueva'), { target: { value: repeated } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar la clave' }));
}

afterEach(cleanup);

describe('the page to put a new password', () => {
  it('asks for the password twice, hidden', () => {
    render(<NewPasswordForm token="token-de-prueba" action={resolving(INITIAL_FORM_STATE)} />);

    expect(screen.getByRole('heading', { name: 'Ponga una clave nueva' })).toBeTruthy();
    expect(screen.getByLabelText('Clave nueva').getAttribute('type')).toBe('password');
    expect(screen.getByLabelText('Repita la clave nueva').getAttribute('type')).toBe('password');
  });

  it('sends the token of the link with the password', async () => {
    const action = resolving(INITIAL_FORM_STATE);

    save(action);

    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    const form = action.mock.calls[0][1];
    expect(String(form.get('token'))).toBe('token-de-prueba');
    expect(String(form.get('next'))).toBe('clave-nueva-123');
    expect(String(form.get('repeated'))).toBe('clave-nueva-123');
  });

  it('marks the field whose rule is not met', async () => {
    const error = 'La clave nueva debe tener al menos 8 caracteres.';

    save(resolving({ error, done: 0, fields: { next: error } }), 'corta');

    await waitFor(() => expect(screen.getByLabelText('Clave nueva').getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByText(error)).toBeTruthy();
    expect(screen.getByLabelText('Repita la clave nueva').getAttribute('aria-invalid')).toBeNull();
  });

  it('says the link no longer serves and offers to ask for another', async () => {
    save(resolving({ error: 'unusable', done: 0, fields: { link: 'unusable' } }));

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Pedir otro enlace' }).getAttribute('href')).toBe('/olvide-mi-clave');
    expect(screen.queryByLabelText('Clave nueva')).toBeNull();
  });
});
