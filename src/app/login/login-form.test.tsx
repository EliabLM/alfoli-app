import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth-client', () => ({ authClient: { signIn: { email: signIn } } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

afterEach(cleanup);

async function enterWith(status: number) {
  signIn.mockResolvedValue({ error: { status } });
  render(<LoginForm />);
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'nadie@ejemplo.test' } });
  fireEvent.change(screen.getByLabelText('Clave'), { target: { value: 'clave-equivocada-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  return screen.findByRole('alert');
}

const invalid = (label: string) => screen.getByLabelText(label).getAttribute('aria-invalid');

describe('LoginForm', () => {
  it('says the correo or the clave do not match and marks both fields', async () => {
    const alert = await enterWith(401);

    expect(alert.textContent).toBe('El correo o la clave no coinciden. Revíselos e intente de nuevo.');
    expect(invalid('Correo')).toBe('true');
    expect(invalid('Clave')).toBe('true');
  });

  it('does not mark the fields when what is wrong is the number of attempts', async () => {
    const alert = await enterWith(429);

    expect(alert.textContent).toBe('Demasiados intentos. Espere un momento y vuelva a intentar.');
    expect(invalid('Correo')).toBeNull();
    expect(invalid('Clave')).toBeNull();
  });
});

describe('LoginForm sin conexión (issue 308)', () => {
  it('says it could not sign in and gives the button back', async () => {
    signIn.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'nadie@ejemplo.test' } });
    fireEvent.change(screen.getByLabelText('Clave'), { target: { value: 'clave-inventada-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos entrar. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Entrar' }).disabled).toBe(false);
  });
});
