import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineModeProvider } from './offline/offline-mode';
import { SignOutButton } from './sign-out-button';

const { calls, leaveSavedCopy, readUnsent, signOut, loadPage } = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    leaveSavedCopy: vi.fn<(owner?: string) => Promise<void>>(async () => void calls.push('leave')),
    readUnsent: vi.fn<(owner: string) => Promise<unknown[]>>(async () => []),
    signOut: vi.fn(async () => void calls.push('signOut')),
    loadPage: vi.fn<(to: string) => void>(() => void calls.push('loadPage')),
  };
});

vi.mock('@/lib/auth-client', () => ({ authClient: { signOut } }));
vi.mock('@/lib/load-page', () => ({ loadPage }));
vi.mock('./offline/saved-copy-store', () => ({ leaveSavedCopy }));
vi.mock('./offline/unsent-store', () => ({ readUnsent }));

const OWNER = 'iglesia-1:persona-1';

const unsent = (count: number) => Array.from({ length: count }, (_, index) => ({ submissionId: `s-${index}` }));

function show(owner: string | undefined = OWNER, enabled = true) {
  render(
    <OfflineModeProvider enabled={enabled} owner={owner}>
      <SignOutButton />
    </OfflineModeProvider>,
  );
}

const press = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  });

const notice = () => screen.queryByRole('dialog', { name: '¿Cerrar sesión?' });

beforeEach(() => {
  calls.length = 0;
  readUnsent.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('cerrar sesión con algo Sin enviar (issue 445)', () => {
  it('with nothing unsent, signs out at once and leaves the copy of this owner', async () => {
    show();
    await press();

    expect(notice()).toBeNull();
    expect(leaveSavedCopy).toHaveBeenCalledWith(OWNER);
    expect(calls).toEqual(['leave', 'signOut', 'loadPage']);
    expect(loadPage).toHaveBeenCalledWith('/login');
  });

  it('with unsent, asks first and says how many, and nothing is deleted nor closed yet', async () => {
    readUnsent.mockResolvedValue(unsent(3));
    show();
    await press();

    const dialog = within(notice()!);
    expect(readUnsent).toHaveBeenCalledWith(OWNER);
    expect(dialog.getByText(/Tiene 3 registros sin enviar\. Si cierra sesión ahora, se borran de este (celular|dispositivo) y no llegan al libro\./)).toBeTruthy();
    expect(dialog.getByText('Espere a tener conexión: se envían solos.')).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Seguir en Alfolí' })).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Cerrar sesión y borrarlos' })).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('with one, says it in the singular', async () => {
    readUnsent.mockResolvedValue(unsent(1));
    show();
    await press();

    expect(within(notice()!).getByText(/Tiene 1 registro sin enviar\. Si cierra sesión ahora, se borra de este (celular|dispositivo) y no llega al libro\./)).toBeTruthy();
  });

  it('Seguir en Alfolí closes the notice and deletes nothing, and asking again asks again', async () => {
    readUnsent.mockResolvedValue(unsent(2));
    show();
    await press();

    await act(async () => {
      fireEvent.click(within(notice()!).getByRole('button', { name: 'Seguir en Alfolí' }));
    });

    expect(notice()).toBeNull();
    expect(calls).toEqual([]);
    expect(loadPage).not.toHaveBeenCalled();
    await press();
    expect(notice()).not.toBeNull();
  });

  it('Cerrar sesión y borrarlos deletes the copy and the unsent of this owner, then signs out and goes to the login', async () => {
    readUnsent.mockResolvedValue(unsent(2));
    show();
    await press();

    await act(async () => {
      fireEvent.click(within(notice()!).getByRole('button', { name: 'Cerrar sesión y borrarlos' }));
    });

    expect(leaveSavedCopy).toHaveBeenCalledWith(OWNER);
    expect(calls).toEqual(['leave', 'signOut', 'loadPage']);
    expect(loadPage).toHaveBeenCalledWith('/login');
  });

  it('closing the notice with Escape is the same as seguir', async () => {
    readUnsent.mockResolvedValue(unsent(2));
    show();
    await press();

    await act(async () => {
      fireEvent.keyDown(notice()!, { key: 'Escape' });
    });

    expect(notice()).toBeNull();
    expect(calls).toEqual([]);
  });

  it('without the flag does not look at what is unsent and signs out at once', async () => {
    show(undefined, false);
    await press();

    expect(readUnsent).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
    expect(calls).toEqual(['leave', 'signOut', 'loadPage']);
  });

  it('if what is unsent cannot be read, signs out as before', async () => {
    readUnsent.mockRejectedValue(new Error('IndexedDB no disponible'));
    show();
    await press();

    expect(notice()).toBeNull();
    expect(calls).toEqual(['leave', 'signOut', 'loadPage']);
  });
});
