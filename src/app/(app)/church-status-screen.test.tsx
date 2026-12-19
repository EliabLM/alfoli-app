import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChurchStatusScreen } from './church-status-screen';

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut: vi.fn(async () => ({})) } }));

afterEach(() => {
  cleanup();
  refresh.mockClear();
});

describe('la pantalla de una iglesia en revisión', () => {
  it('dice que está en revisión, sin menú, y deja salir', () => {
    render(<ChurchStatusScreen status="PENDING" churchName="Casa de Oración Ejemplo" registeredOn="18 de diciembre de 2026" withdrawnOn={null} purgeOn={null} />);

    expect(screen.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeTruthy();
    expect(screen.getByText(/Casa de Oración Ejemplo/)).toBeTruthy();
    expect(screen.getByText(/podrá registrar movimientos e invitar a los pastores/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});

describe('la pantalla de una iglesia en revisión, con su fecha de registro', () => {
  it('dice cuándo se registró la iglesia y que la app lo lleva a Inicio al activarla', () => {
    render(<ChurchStatusScreen status="PENDING" churchName="Casa de Oración Ejemplo" registeredOn="18 de diciembre de 2026" withdrawnOn={null} purgeOn={null} />);

    expect(screen.getByText(/Registramos/).textContent).toBe(
      'Registramos Casa de Oración Ejemplo el 18 de diciembre de 2026. Cuando Alfolí la active, podrá registrar movimientos e invitar a los pastores.',
    );
    expect(screen.getByText(/al activarla, la app lo lleva a Inicio/)).toBeTruthy();
  });

  it('vuelve a revisar si ya la activaron, sin salir de la pantalla', () => {
    render(<ChurchStatusScreen status="PENDING" churchName="Casa de Oración Ejemplo" registeredOn="18 de diciembre de 2026" withdrawnOn={null} purgeOn={null} />);

    fireEvent.click(screen.getByRole('button', { name: 'Revisar de nuevo' }));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('no inventa la fecha si no la tiene', () => {
    render(<ChurchStatusScreen status="PENDING" churchName="Casa de Oración Ejemplo" registeredOn={null} withdrawnOn={null} purgeOn={null} />);

    expect(screen.queryByText(/Registramos/)).toBeNull();
    expect(screen.getByText(/Alfolí está revisando el registro de/)).toBeTruthy();
  });
});

describe('la pantalla de una iglesia retirada', () => {
  it('dice que ya no usa Alfolí y cuándo se borran sus datos', () => {
    render(
      <ChurchStatusScreen
        status="WITHDRAWN"
        churchName="Casa de Oración Ejemplo"
        registeredOn={null}
        withdrawnOn="15 de enero de 2027"
        purgeOn="14 de febrero de 2027"
      />,
    );

    expect(screen.getByRole('heading', { name: 'Casa de Oración Ejemplo ya no usa Alfolí' })).toBeTruthy();
    expect(screen.getByText(/La iglesia dejó Alfolí el 15 de enero de 2027/)).toBeTruthy();
    expect(screen.getByText(/Sus datos se borran el 14 de febrero de 2027/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('no inventa fechas si no las tiene', () => {
    render(<ChurchStatusScreen status="WITHDRAWN" churchName="Casa de Oración Ejemplo" registeredOn={null} withdrawnOn={null} purgeOn={null} />);

    expect(screen.queryByText(/Sus datos se borran/)).toBeNull();
    expect(screen.queryByText(/La iglesia dejó Alfolí/)).toBeNull();
  });
});
