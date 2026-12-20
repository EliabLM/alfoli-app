import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PASSWORD_CHANGED } from '@/domain/password-reset';
import { LoginForm } from './login-form';

const signIn = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());
const notice = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth-client', () => ({ authClient: { signIn: { email: signIn }, signOut } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));
vi.mock('./actions', () => ({ withdrawalNoticeAction: notice }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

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

describe('LoginForm con una iglesia retirada (issue 380)', () => {
  const WITHDRAWN = 'Iglesia Monte de Prueba ya no usa Alfolí. Sus datos se borran el 14 de febrero de 2027.';

  async function enterCorrectly() {
    signIn.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({});
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'ana@ejemplo.test' } });
    fireEvent.change(screen.getByLabelText('Clave'), { target: { value: 'clave-inventada-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  }

  it('shows the notice with the day of the deletion, closes the session and keeps the email', async () => {
    notice.mockResolvedValue(WITHDRAWN);

    await enterCorrectly();

    expect((await screen.findByRole('alert')).textContent).toBe(WITHDRAWN);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>('Correo').value).toBe('ana@ejemplo.test');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Entrar' }).disabled).toBe(false);
  });

  it('goes to the app as always when there is no notice', async () => {
    notice.mockResolvedValue(null);

    await enterCorrectly();

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('goes to the app if the check fails, so the withdrawn screen still shows', async () => {
    notice.mockRejectedValue(new Error('sin conexión'));

    await enterCorrectly();

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('LoginForm after the password changed (issue 415)', () => {
  it('says the password changed and to enter with the new one', () => {
    render(<LoginForm notice={PASSWORD_CHANGED} />);

    expect(screen.getByRole('status').textContent).toBe('Su clave cambió. Ingrese con la nueva.');
  });

  it('says nothing without a notice', () => {
    render(<LoginForm />);

    expect(screen.queryByRole('status')).toBeNull();
  });
});
