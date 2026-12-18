import { Suspense, use, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeError from './(home)/error';
import AuditError from './bitacora/error';
import ReconciliationError from './conciliacion/error';
import AccountsError from './cuentas/error';
import FundsError from './fondos/(list)/error';
import LedgerError from './libro/error';
import MemberHistoryError from './miembros/[id]/error';
import MembersError from './miembros/(list)/error';
import ProfileError from './perfil/error';

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));

const SCREENS = [
  ['Inicio', HomeError],
  ['Libro', LedgerError],
  ['Conciliación', ReconciliationError],
  ['Cuentas', AccountsError],
  ['Fondos', FundsError],
  ['Miembros', MembersError],
  ['Historial del miembro', MemberHistoryError],
  ['Bitácora', AuditError],
  ['Perfil', ProfileError],
] as const;

function Answer({ pending }: { pending: Promise<void> | null }) {
  if (pending) use(pending);
  return null;
}

function StillLoading({ ScreenError }: { ScreenError: (typeof SCREENS)[number][1] }) {
  const [pending, setPending] = useState<Promise<void> | null>(null);
  router.refresh.mockImplementation(() => setPending(held));
  return (
    <>
      <Suspense>
        <Answer pending={pending} />
      </Suspense>
      <ScreenError error={new Error('sin conexión')} reset={() => {}} />
    </>
  );
}

let held: Promise<void>;
let answer: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  held = new Promise<void>((resolve) => (answer = resolve));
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

  it.each(SCREENS)('%s says it is retrying and takes no second tap until the server answers', async (_, ScreenError) => {
    render(<StillLoading ScreenError={ScreenError} />);

    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' })));
    const busy = screen.getByRole<HTMLButtonElement>('button');
    const shown = { text: busy.textContent, disabled: busy.disabled };
    fireEvent.click(busy);
    await act(async () => answer());

    expect(shown).toEqual({ text: 'Reintentando…', disabled: true });
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Intentar de nuevo' }).disabled).toBe(false);
  });
});

describe('Intentar de nuevo sin conexión', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(SCREENS)('%s stays as it is, because asking would leave the app', (_, ScreenError) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const reset = vi.fn();
    render(<ScreenError error={new Error('sin conexión')} reset={reset} />);

    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));

    expect(router.refresh).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
  });
});

describe('«Intentar de nuevo» tocado sin conexión (issue 281)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const NOTICE = 'Sigue sin conexión. Revise el internet e intente de nuevo.';
  const tap = () => fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));

  it.each(SCREENS)('%s lo dice y lo quita al volver la conexión', (_, ScreenError) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<ScreenError error={new Error('sin conexión')} reset={() => {}} />);
    expect(screen.queryByText(NOTICE)).toBeNull();

    tap();

    expect(screen.getByRole('status').textContent).toBe(NOTICE);

    act(() => void window.dispatchEvent(new Event('online')));

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('se quita al reintentar con conexión', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<LedgerError error={new Error('sin conexión')} reset={() => {}} />);
    tap();
    expect(screen.getByText(NOTICE)).toBeTruthy();

    online.mockReturnValue(true);
    tap();

    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe('la conciliación que no cargó (issue 281)', () => {
  it('lo dice en español, sin dar por guardado lo que se intentaba guardar', () => {
    render(<ReconciliationError error={new Error('sin conexión')} reset={() => {}} />);

    expect(screen.getByRole('heading', { name: 'Conciliación' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar la conciliación');
    expect(screen.getByText('Revise la conexión a internet e intente de nuevo. Si estaba guardando algo, compruebe que haya quedado.')).toBeTruthy();
  });
});

describe('el Libro que no cargó (issue 281)', () => {
  it('no dice que lo registrado está guardado, sino que lo compruebe', () => {
    render(<LedgerError error={new Error('sin conexión')} reset={() => {}} />);

    expect(screen.queryByText(/está guardado/)).toBeNull();
    expect(screen.getByText('Revise la conexión a internet e intente de nuevo. Si estaba guardando algo, compruebe que haya quedado.')).toBeTruthy();
  });
});
