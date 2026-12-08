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
  // jsdom does not lay out: the tooltips only need these to exist.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** What the mouse does when it rests on an element. */
function hover(element: HTMLElement) {
  act(() => {
    fireEvent.pointerMove(element, { pointerType: 'mouse' });
  });
}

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

describe('AppSidebar: names of the hidden icons (ALF-35)', () => {
  it('with the menu hidden, each section shows its name when the mouse rests on its icon', async () => {
    for (const section of ['Libro', 'Miembros', 'Bitácora']) {
      const { unmount } = renderSidebar(false);
      hover(screen.getByRole('link', { name: section }));
      expect((await screen.findByRole('tooltip')).textContent).toBe(section);
      unmount();
    }
  });

  it('the panel button says «Mostrar menú» when the mouse rests on it', async () => {
    renderSidebar(false);
    hover(screen.getByRole('button', { name: 'Mostrar menú' }));
    expect((await screen.findByRole('tooltip')).textContent).toBe('Mostrar menú');
  });

  it('a section reached with the keyboard also shows its name', async () => {
    renderSidebar(false);
    act(() => {
      screen.getByRole('link', { name: 'Conciliar' }).focus();
    });
    expect((await screen.findByRole('tooltip')).textContent).toBe('Conciliar');
  });

  it('with the menu visible the names are already written, so there are no tooltips', async () => {
    renderSidebar(true);
    hover(screen.getByRole('link', { name: 'Miembros' }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
