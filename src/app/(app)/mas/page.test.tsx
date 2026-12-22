import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/components/theme';
import MorePage from './page';

const { router, signOut, loadPage, requireAppAccess, enabled } = vi.hoisted(() => ({
  loadPage: vi.fn(),
  enabled: { flags: new Set<string>() },
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), prefetch: vi.fn() },
  signOut: vi.fn(async () => ({})),
  requireAppAccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/mas', useRouter: () => router }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut } }));
vi.mock('@/lib/load-page', () => ({ loadPage }));
vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/page-flags', () => ({ getEnabledFlags: async () => enabled.flags }));

const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };
const CHURCH = 'Iglesia de Prueba';

async function renderMore(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: USER, church: { name: CHURCH, role } });
  const page = await MorePage();
  return render(<ThemeProvider>{page}</ThemeProvider>);
}

const account = () => within(screen.getByRole('region', { name: 'Su cuenta' }));

const precedes = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  vi.clearAllMocks();
  enabled.flags = new Set();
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
    expect(loadPage).toHaveBeenCalledWith('/login');
  });
});

describe('Más y los textos legales', () => {
  it('con el flag apagado el tesorero sigue con la plantilla de autorización y sin «Textos legales»', async () => {
    await renderMore('TREASURER');

    expect(screen.getByRole('link', { name: /Plantilla de autorización de datos/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Textos legales/ })).toBeNull();
  });

  it.each(['TREASURER', 'PASTOR'] as const)('con el flag encendido lleva a «Textos legales» y quita la plantilla (%s)', async (role) => {
    enabled.flags = new Set(['legal-texts']);
    await renderMore(role);

    const group = within(screen.getByRole('region', { name: 'La iglesia' }));
    expect(group.getByRole('link', { name: /Textos legales/ }).getAttribute('href')).toBe('/textos-legales');
    expect(screen.queryByRole('link', { name: /Plantilla de autorización/ })).toBeNull();
  });
});

describe('Más y «La iglesia»', () => {
  it('no muestra el grupo mientras el flag church-details está apagado', async () => {
    await renderMore('TREASURER');

    expect(screen.queryByRole('heading', { name: 'La iglesia' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Datos de la iglesia/ })).toBeNull();
  });

  it.each(['TREASURER', 'PASTOR'] as const)('lleva «Datos de la iglesia» a su pantalla, en un grupo aparte (%s)', async (role) => {
    enabled.flags = new Set(['church-details']);
    await renderMore(role);

    const group = within(screen.getByRole('region', { name: 'La iglesia' }));
    expect(group.getByRole('link', { name: /Datos de la iglesia/ }).getAttribute('href')).toBe('/iglesia');
    expect(group.queryByRole('link', { name: /Bitácora/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Bitácora/ })).toBeTruthy();
  });
});


describe('Más y la copia en Excel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('no muestra la tarjeta mientras el flag excel-export está apagado', async () => {
    await renderMore('TREASURER');

    expect(screen.queryByRole('region', { name: 'Copia de todo en Excel' })).toBeNull();
  });

  it.each(['TREASURER', 'PASTOR'] as const)('con el flag encendido ofrece la tarjeta con el nombre del archivo, antes de cerrar sesión (%s)', async (role) => {
    enabled.flags = new Set(['excel-export']);
    await renderMore(role);

    const card = screen.getByRole('region', { name: 'Copia de todo en Excel' });
    expect(within(card).getByText(/Se llama Iglesia-de-Prueba-2026-12-18\.xlsx\./)).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Descargar Excel' })).toBeTruthy();
    expect(precedes(card, screen.getByRole('button', { name: 'Cerrar sesión' }))).toBe(true);
  });
});
