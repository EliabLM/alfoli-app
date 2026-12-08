import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileError from './error';
import ProfileLoading from './loading';
import ProfilePage, { metadata } from './page';

const { router, requireAppAccess } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  requireAppAccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/server/current', () => ({ requireAppAccess }));

/** Invented data: never a real member or treasurer of the pilot church. */
const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };
const CHURCH = 'Iglesia de Prueba';

async function renderProfile(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: USER, church: { name: CHURCH, role } });
  return render(await ProfilePage());
}

/** What the card says for each datum: its label and the lines under it. */
function data(): Record<string, string[]> {
  const card = screen.getByRole('region', { name: 'Sus datos' });
  return Object.fromEntries(
    within(card)
      .getAllByRole('term')
      .map((term) => {
        const lines: string[] = [];
        for (let next = term.nextElementSibling; next; next = next.nextElementSibling) lines.push(next.textContent ?? '');
        return [term.textContent ?? '', lines];
      }),
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('Perfil (ALF-93)', () => {
  it('the tab says Perfil', () => {
    expect(metadata.title).toBe('Perfil');
  });

  it('the treasurer reads their name, email with its note, role and church', async () => {
    await renderProfile('TREASURER');

    expect(screen.getByRole('heading', { level: 1, name: 'Perfil' })).toBeTruthy();
    expect(data()).toEqual({
      Nombre: ['Lucía Vargas'],
      Correo: ['lucia.vargas@correo.com', 'Con este correo entra a Alfolí. No se puede cambiar.'],
      Rol: ['Tesorero'],
      Iglesia: [CHURCH],
    });
  });

  it('the pastor reads the same, with the role that only reads', async () => {
    await renderProfile('PASTOR');

    expect(data().Rol).toEqual(['Pastor · solo consulta']);
    expect(data().Nombre).toEqual(['Lucía Vargas']);
    expect(data().Iglesia).toEqual([CHURCH]);
  });

  it('nothing is edited yet: no fields and no buttons', async () => {
    const { container } = await renderProfile('TREASURER');

    expect(container.querySelectorAll('input, button, textarea, select, form')).toHaveLength(0);
  });

  it('a phone goes back to Más', async () => {
    await renderProfile('TREASURER');

    expect(screen.getByRole('link', { name: 'Más' }).getAttribute('href')).toBe('/mas');
  });

  it('while it loads, says so under the title', () => {
    render(<ProfileLoading />);

    expect(screen.getByRole('heading', { level: 1, name: 'Perfil' })).toBeTruthy();
    expect(screen.getByLabelText('Cargando su perfil').getAttribute('aria-busy')).toBe('true');
  });

  it('when it does not load, says what to do and asks the server again', () => {
    const reset = vi.fn();
    render(<ProfileError error={new Error('sin conexión')} reset={reset} />);

    expect(screen.getByRole('heading', { name: 'No pudimos cargar su perfil' })).toBeTruthy();
    expect(screen.getByText('Revise la conexión a internet e intente de nuevo.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});
