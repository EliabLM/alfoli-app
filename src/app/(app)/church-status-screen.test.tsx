import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChurchStatusScreen } from './church-status-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut: vi.fn(async () => ({})) } }));

afterEach(cleanup);

describe('la pantalla de una iglesia en revisión', () => {
  it('dice que está en revisión, sin menú, y deja salir', () => {
    render(<ChurchStatusScreen status="PENDING" churchName="Casa de Oración Ejemplo" withdrawnOn={null} purgeOn={null} />);

    expect(screen.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeTruthy();
    expect(screen.getByText(/Casa de Oración Ejemplo/)).toBeTruthy();
    expect(screen.getByText(/podrá registrar movimientos e invitar a los pastores/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});

describe('la pantalla de una iglesia retirada', () => {
  it('dice que ya no usa Alfolí y cuándo se borran sus datos', () => {
    render(
      <ChurchStatusScreen status="WITHDRAWN" churchName="Casa de Oración Ejemplo" withdrawnOn="15 de enero de 2027" purgeOn="14 de febrero de 2027" />,
    );

    expect(screen.getByRole('heading', { name: 'Casa de Oración Ejemplo ya no usa Alfolí' })).toBeTruthy();
    expect(screen.getByText(/La iglesia dejó Alfolí el 15 de enero de 2027/)).toBeTruthy();
    expect(screen.getByText(/Sus datos se borran el 14 de febrero de 2027/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('no inventa fechas si no las tiene', () => {
    render(<ChurchStatusScreen status="WITHDRAWN" churchName="Casa de Oración Ejemplo" withdrawnOn={null} purgeOn={null} />);

    expect(screen.queryByText(/Sus datos se borran/)).toBeNull();
    expect(screen.queryByText(/La iglesia dejó Alfolí/)).toBeNull();
  });
});
