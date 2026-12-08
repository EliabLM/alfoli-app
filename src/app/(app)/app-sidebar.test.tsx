import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/components/theme';
import { isSidebarOpen, SIDEBAR_COOKIE } from '@/lib/sidebar-state';
import { AppSidebar } from './app-sidebar';
import { navigationFor } from './navigation';

const { location, router, signOut } = vi.hoisted(() => ({
  location: { pathname: '/libro' },
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), prefetch: vi.fn() },
  signOut: vi.fn(async () => ({})),
}));

vi.mock('next/navigation', () => ({ usePathname: () => location.pathname, useRouter: () => router }));

vi.mock('@/lib/auth-client', () => ({ authClient: { signOut } }));

/** Invented data: never a real member or treasurer of the pilot church. */
const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };

function renderSidebar(defaultOpen: boolean) {
  const { tabs, more } = navigationFor('TREASURER');
  return render(
    <ThemeProvider>
      <AppSidebar defaultOpen={defaultOpen} churchName="Iglesia de Prueba" user={USER} roleLabel="Tesorero" items={[...tabs, ...more]} />
    </ThemeProvider>,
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
  localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
  vi.clearAllMocks();
  location.pathname = '/libro';
  // jsdom has no matchMedia: the device is in light mode.
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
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

/** The foot of the menu: what is under the line below the sections. */
const foot = () => within(screen.getByRole('group', { name: 'Usuario' }));

describe('AppSidebar: the foot (ALF-35)', () => {
  it('visible: initials, name, role and email, then Tema and Cerrar sesión, one below the other', () => {
    renderSidebar(true);

    for (const text of ['LV', 'Lucía Vargas', 'Tesorero', 'lucia.vargas@correo.com']) {
      expect(foot().getByText(text)).toBeTruthy();
    }
    const theme = foot().getByRole('radiogroup', { name: 'Tema' });
    const signOutButton = foot().getByRole('button', { name: 'Cerrar sesión' });
    // In sight without opening any menu, the theme first.
    expect(theme.compareDocumentPosition(signOutButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hidden: only the initials, the theme icon and the sign out icon', async () => {
    renderSidebar(false);

    expect(foot().getByText('LV')).toBeTruthy();
    expect(foot().queryByText('lucia.vargas@correo.com')).toBeNull();
    expect(foot().queryByRole('radiogroup', { name: 'Tema' })).toBeNull();
    expect(foot().getByRole('button', { name: /^Tema: / })).toBeTruthy();
    expect(foot().getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();

  });

  it('hidden: each click on the theme icon moves on to the next theme, Claro → Oscuro → Sistema', () => {
    renderSidebar(false);
    const html = document.documentElement;
    const themeButton = () => foot().getByRole('button', { name: /^Tema: / });
    const icon = () => themeButton().querySelector('svg')!.getAttribute('class');

    // Sistema by default: the screen icon, and the name says what comes next.
    expect(themeButton().getAttribute('aria-label')).toBe('Tema: Sistema. Cambiar a Claro');
    expect(icon()).toContain('lucide-monitor');

    act(() => {
      fireEvent.click(themeButton());
    });
    expect(themeButton().getAttribute('aria-label')).toBe('Tema: Claro. Cambiar a Oscuro');
    expect(icon()).toContain('lucide-sun');
    expect(localStorage.getItem('theme')).toBe('light');
    expect(html.classList.contains('dark')).toBe(false);

    act(() => {
      fireEvent.click(themeButton());
    });
    expect(themeButton().getAttribute('aria-label')).toBe('Tema: Oscuro. Cambiar a Sistema');
    expect(icon()).toContain('lucide-moon');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(html.classList.contains('dark')).toBe(true);

    act(() => {
      fireEvent.click(themeButton());
    });
    expect(themeButton().getAttribute('aria-label')).toBe('Tema: Sistema. Cambiar a Claro');
    expect(localStorage.getItem('theme')).toBe('system');
    expect(html.classList.contains('dark')).toBe(false);
  });

  it.each([true, false])('Cerrar sesión closes the session and goes to the login (menu visible: %s)', async (open) => {
    renderSidebar(open);
    await act(async () => {
      fireEvent.click(foot().getByRole('button', { name: 'Cerrar sesión' }));
    });
    expect(signOut).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});

describe('AppSidebar: keyboard and screen readers (ALF-37)', () => {
  it('the panel button says whether the menu is open', () => {
    renderSidebar(true);
    expect(screen.getByRole('button', { name: 'Ocultar menú' }).getAttribute('aria-expanded')).toBe('true');

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    });
    expect(screen.getByRole('button', { name: 'Mostrar menú' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('hidden: the initials are reached with the keyboard and say they open the profile', async () => {
    renderSidebar(false);
    const initials = foot().getByRole('link', { name: 'Perfil' });

    act(() => {
      initials.focus();
    });
    expect(document.activeElement).toBe(initials);
    expect((await screen.findByRole('tooltip')).textContent).toBe('Perfil · Lucía Vargas');
  });
});

describe('AppSidebar: the way to the profile (ALF-93)', () => {
  const profile = () => foot().getByRole('link', { name: 'Perfil' });

  it('visible: Perfil goes between the user and the theme', () => {
    renderSidebar(true);

    expect(profile().getAttribute('href')).toBe('/perfil');
    const email = foot().getByText('lucia.vargas@correo.com');
    const theme = foot().getByRole('radiogroup', { name: 'Tema' });
    expect(email.compareDocumentPosition(profile()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(profile().compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hidden: the circle of initials opens the profile and shows the name when the mouse rests on it', async () => {
    renderSidebar(false);

    expect(profile().getAttribute('href')).toBe('/perfil');
    expect(profile().textContent).toBe('LV');
    hover(profile());
    expect((await screen.findByRole('tooltip')).textContent).toBe('Perfil · Lucía Vargas');
  });

  it.each([true, false])('marks Perfil as the current page only on the profile (menu visible: %s)', (open) => {
    const first = renderSidebar(open);
    expect(profile().getAttribute('aria-current')).toBeNull();
    first.unmount();

    location.pathname = '/perfil';
    renderSidebar(open);
    expect(profile().getAttribute('aria-current')).toBe('page');
  });
});
