import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/components/theme';
import MorePage from './page';

const { router, signOut, requireAppAccess } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), prefetch: vi.fn() },
  signOut: vi.fn(async () => ({})),
  requireAppAccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/mas', useRouter: () => router }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut } }));
vi.mock('@/server/current', () => ({ requireAppAccess }));

/** Invented data: never a real member or treasurer of the pilot church. */
const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };
const CHURCH = 'Iglesia de Prueba';

async function renderMore(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: USER, church: { name: CHURCH, role } });
  const page = await MorePage();
  return render(<ThemeProvider>{page}</ThemeProvider>);
}

const account = () => within(screen.getByRole('region', { name: 'Su cuenta' }));

/** True when `first` comes before `second` on the screen. */
const precedes = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  vi.clearAllMocks();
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Más on a phone (ALF-36)', () => {
  it('shows the account with initials, name, role, church and email', async () => {
    await renderMore('TREASURER');

    for (const text of ['LV', 'Lucía Vargas', `Tesorero · ${CHURCH}`, 'lucia.vargas@correo.com']) {
      expect(account().getByText(text)).toBeTruthy();
    }
  });

  it('goes in this order: account, Tema, sections and Cerrar sesión at the end', async () => {
    const { container } = await renderMore('TREASURER');

    const card = screen.getByRole('region', { name: 'Su cuenta' });
    const theme = screen.getByRole('radiogroup', { name: 'Tema' });
    const sections = screen.getAllByRole('link').filter((link) => !card.contains(link));
    const button = screen.getByRole('button', { name: 'Cerrar sesión' });

    expect(precedes(card, theme)).toBe(true);
    expect(precedes(theme, sections[0])).toBe(true);
    expect(precedes(sections[sections.length - 1], button)).toBe(true);
    const focusable = container.querySelectorAll('a, button, input');
    expect(focusable[focusable.length - 1]).toBe(button);
  });

  it('the pastor sees the same account, with the role that only reads', async () => {
    await renderMore('PASTOR');

    for (const text of ['Lucía Vargas', 'Pastor · solo consulta', CHURCH, 'lucia.vargas@correo.com']) {
      expect(account().getByText(text)).toBeTruthy();
    }
  });

  it.each(['TREASURER', 'PASTOR'] as const)('the account card leads to the profile (%s)', async (role) => {
    await renderMore(role);

    expect(account().getByRole('link', { name: 'Perfil' }).getAttribute('href')).toBe('/perfil');
  });

  it('Cerrar sesión closes the session and goes to the login', async () => {
    await renderMore('TREASURER');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    });

    expect(signOut).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});
