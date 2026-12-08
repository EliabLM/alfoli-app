import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isSidebarOpen, SIDEBAR_COOKIE } from '@/lib/sidebar-state';
import { AppSidebar } from './app-sidebar';
import { navigationFor } from './navigation';

vi.mock('next/navigation', () => ({
  usePathname: () => '/libro',
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock('@/lib/auth-client', () => ({ authClient: { signOut: vi.fn(async () => ({})) } }));

/** Invented data: never a real member or treasurer of the pilot church. */
const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };

function renderSidebar(defaultOpen: boolean) {
  const { tabs, more } = navigationFor('TREASURER');
  return render(
    <AppSidebar defaultOpen={defaultOpen} churchName="Iglesia de Prueba" user={USER} roleLabel="Tesorero" items={[...tabs, ...more]} />,
  );
}

/** The value this device keeps for the menu, as the next request would send it. */
function savedCookie(): string | undefined {
  return document.cookie
    .split('; ')
    .find((pair) => pair.startsWith(`${SIDEBAR_COOKIE}=`))
    ?.split('=')[1];
}

const menu = () => screen.getByRole('complementary', { name: 'Menú' });

beforeEach(() => {
  document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

afterEach(() => {
  cleanup();
});

describe('AppSidebar: hide and show (ALF-35)', () => {
  it('is visible the first time on a device, with the name of every section', () => {
    renderSidebar(isSidebarOpen(savedCookie()));

    expect(menu().dataset.state).toBe('expanded');
    expect(screen.getByRole('button', { name: 'Ocultar menú' })).toBeTruthy();
    expect(screen.getByText('Bitácora')).toBeTruthy();
  });

  it('the panel button hides the menu down to its icons and shows it again', () => {
    renderSidebar(true);

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    });
    expect(menu().dataset.state).toBe('collapsed');
    expect(screen.queryByRole('button', { name: 'Ocultar menú' })).toBeNull();
    // Every section is still there, as an icon that keeps its name for screen readers.
    expect(screen.getByRole('link', { name: 'Miembros' })).toBeTruthy();

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar menú' }));
    });
    expect(menu().dataset.state).toBe('expanded');
  });

  it('remembers on this device that the menu was left hidden, and that it was shown again', () => {
    const first = renderSidebar(true);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    });
    first.unmount();

    const second = renderSidebar(isSidebarOpen(savedCookie()));
    expect(menu().dataset.state).toBe('collapsed');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar menú' }));
    });
    second.unmount();

    renderSidebar(isSidebarOpen(savedCookie()));
    expect(menu().dataset.state).toBe('expanded');
  });
});
