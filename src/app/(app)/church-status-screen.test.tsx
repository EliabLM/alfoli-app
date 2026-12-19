import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChurchStatusScreen, type AcceptedTextView } from './church-status-screen';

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

describe('la pantalla de una iglesia retirada, con lo que sumó el Design', () => {
  const withdrawn = { status: 'WITHDRAWN' as const, churchName: 'Casa de Oración Ejemplo', registeredOn: null, withdrawnOn: '15 de enero de 2027', purgeOn: '14 de febrero de 2027' };

  it('dice que el Excel se entregó y ofrece el correo de Alfolí para pedir la reactivación', () => {
    render(<ChurchStatusScreen {...withdrawn} excelDelivered alfoliEmail="alfoli@ejemplo.test" />);

    expect(screen.getByText('Alfolí le entregó su libro completo en Excel.')).toBeTruthy();
    expect(screen.getByText(/antes de esa fecha escribiendo a/)).toBeTruthy();
    const link = screen.getByRole('link', { name: 'alfoli@ejemplo.test' });
    expect(link.getAttribute('href')).toBe('mailto:alfoli@ejemplo.test');
  });

  it('sin correo no muestra la línea del correo, pero sí la del Excel', () => {
    render(<ChurchStatusScreen {...withdrawn} excelDelivered alfoliEmail={null} />);

    expect(screen.getByText('Alfolí le entregó su libro completo en Excel.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/escribiendo a/)).toBeNull();
    expect(screen.getByText(/Sus datos se borran el 14 de febrero de 2027\. Si fue un error, el representante puede pedir que la reactiven antes de esa fecha\.$/)).toBeTruthy();
  });

  it('sin lo nuevo, queda como antes', () => {
    render(<ChurchStatusScreen {...withdrawn} />);

    expect(screen.queryByText(/Excel/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('la pantalla de una iglesia en revisión, con los textos que aceptó', () => {
  const pending = { status: 'PENDING' as const, churchName: 'Casa de Oración Ejemplo', registeredOn: '18 de diciembre de 2026', withdrawnOn: null, purgeOn: null };
  const line = (type: AcceptedTextView['type'], title: string, extra: Partial<AcceptedTextView> = {}): AcceptedTextView => ({
    type,
    title,
    version: '1',
    currentVersion: '1',
    acceptedOn: '18 de diciembre de 2026',
    readable: true,
    blocks: [{ kind: 'paragraph', segments: [{ text: `Texto de ${title}` }] }],
    ...extra,
  });
  const texts = [
    line('TERMS', 'Términos de servicio y contrato de transmisión'),
    line('ALFOLI_NOTICE', 'Aviso de privacidad de Alfolí'),
    line('CHURCH_NOTICE', 'Aviso de privacidad de Casa de Oración Ejemplo'),
  ];

  it('no ofrece verlos si no los tiene', () => {
    render(<ChurchStatusScreen {...pending} acceptedTexts={null} />);

    expect(screen.queryByRole('button', { name: 'Ver los textos que aceptó' })).toBeNull();
  });

  it('abre los tres textos con su versión y la fecha en que los aceptó', () => {
    render(<ChurchStatusScreen {...pending} acceptedTexts={texts} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ver los textos que aceptó' }));

    const dialog = screen.getByRole('dialog', { name: 'Textos que aceptó' });
    for (const text of texts) expect(within(dialog).getByText(text.title)).toBeTruthy();
    expect(within(dialog).getAllByText('Versión 1 · Aceptado el 18 de diciembre de 2026')).toHaveLength(3);
  });

  it('deja leer cada texto y volver a la lista', () => {
    render(<ChurchStatusScreen {...pending} acceptedTexts={texts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver los textos que aceptó' }));

    fireEvent.click(screen.getByRole('button', { name: /Leer el texto completo: Aviso de privacidad de Alfolí/ }));

    expect(screen.getByText('Texto de Aviso de privacidad de Alfolí')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('dialog', { name: 'Textos que aceptó' })).toBeTruthy();
  });

  it('si el repo ya no guarda la versión que aceptó, dice cuál aceptó y no inventa el texto', () => {
    const old = line('TERMS', 'Términos de servicio y contrato de transmisión', { version: '0', currentVersion: '1', readable: false, blocks: null });
    render(<ChurchStatusScreen {...pending} acceptedTexts={[old]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver los textos que aceptó' }));

    expect(screen.getByText('Versión 0 · Aceptado el 18 de diciembre de 2026')).toBeTruthy();
    expect(screen.getByText(/ya no está disponible para leer/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Leer el texto completo/ })).toBeNull();
  });
});
