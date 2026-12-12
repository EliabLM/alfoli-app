import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeError from './(home)/error';
import AuditError from './bitacora/error';
import AccountsError from './cuentas/error';
import FundsError from './fondos/(list)/error';
import LedgerError from './libro/error';
import MembersError from './miembros/error';

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));

const SCREENS = [
  ['Inicio', HomeError],
  ['Libro', LedgerError],
  ['Cuentas', AccountsError],
  ['Fondos', FundsError],
  ['Miembros', MembersError],
  ['Bitácora', AuditError],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('Intentar de nuevo en una pantalla que no cargó', () => {
  it.each(SCREENS)('%s asks the server again', (_, ScreenError) => {
    const reset = vi.fn();
    render(<ScreenError error={new Error('sin conexión')} reset={reset} />);

    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));

    expect(router.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});
