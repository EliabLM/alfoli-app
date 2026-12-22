import { describe, expect, it } from 'vitest';
import { filterNavigation, isActive, MORE_HREF, navigationFor } from './navigation';

describe('navigationFor', () => {
  it('the treasurer gets Inicio · Libro · Conciliar · Miembros in the bar and the rest, with Cuentas after Fondos, in Más', () => {
    const { tabs, more } = navigationFor('TREASURER');
    expect(tabs.map((t) => t.label)).toEqual(['Inicio', 'Libro', 'Conciliar', 'Miembros']);
    expect(tabs.map((t) => t.href)).toEqual(['/', '/libro', '/conciliacion', '/miembros']);
    expect(more.map((m) => m.label)).toEqual(['Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']);
    expect(more.map((m) => m.href)).toEqual(['/fondos', '/cuentas', '/ministerios', '/rubros', '/equipo', '/bitacora']);
  });

  it('the pastor gets Inicio · Libro · Actas in the bar (and Más) and Miembros, Equipo, Bitácora and the catalogs in Más', () => {
    const { tabs, more } = navigationFor('PASTOR');
    expect(tabs.map((t) => t.label)).toEqual(['Inicio', 'Libro', 'Actas']);
    expect(tabs.map((t) => t.href)).toEqual(['/', '/libro', '/conciliacion']);
    expect(more.map((m) => m.label)).toEqual(['Miembros', 'Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']);
  });

  it('the pastor is offered no screen that only writes', () => {
    const { tabs, more } = navigationFor('PASTOR');
    const hrefs = [...tabs, ...more].map((i) => i.href);
    expect(hrefs).not.toContain('/libro/nuevo');
    expect(hrefs.every((href) => !/editar|nuevo|invitar/.test(href))).toBe(true);
  });

  it.each(['TREASURER', 'PASTOR'] as const)('%s ve «Datos de la iglesia» antes de la Bitácora solo con el flag church-details', (role) => {
    const off = navigationFor(role, new Set()).more.map((item) => item.label);
    const on = navigationFor(role, new Set(['church-details'])).more;

    expect(off).not.toContain('Datos de la iglesia');
    expect(on.map((item) => item.label).slice(-2)).toEqual(['Datos de la iglesia', 'Bitácora']);
    expect(on.find((item) => item.label === 'Datos de la iglesia')).toMatchObject({ href: '/iglesia', group: 'La iglesia' });
  });

  it.each(['TREASURER', 'PASTOR'] as const)('%s ve «Textos legales» en el grupo de la iglesia solo con el flag legal-texts', (role) => {
    const off = navigationFor(role, new Set(['church-details'])).more.map((item) => item.label);
    const on = navigationFor(role, new Set(['church-details', 'legal-texts'])).more;

    expect(off).not.toContain('Textos legales');
    expect(on.map((item) => item.label).slice(-3)).toEqual(['Datos de la iglesia', 'Textos legales', 'Bitácora']);
    expect(on.find((item) => item.label === 'Textos legales')).toMatchObject({ href: '/textos-legales', group: 'La iglesia' });
  });

  it('a user without a church has no sections', () => {
    expect(navigationFor(null)).toEqual({ tabs: [], more: [] });
  });
});

describe('isActive', () => {
  it('marks the section of the current path, including its sub pages', () => {
    expect(isActive('/libro', '/libro')).toBe(true);
    expect(isActive('/libro/abc/editar', '/libro')).toBe(true);
    expect(isActive('/libro', '/conciliacion')).toBe(false);
  });

  it('marks Inicio only on the home page, not on every section', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/libro', '/')).toBe(false);
  });

  it('does not confuse paths that only share a prefix', () => {
    expect(isActive('/libros', '/libro')).toBe(false);
  });

  it('exposes the Más path', () => {
    expect(MORE_HREF).toBe('/mas');
  });
});

describe('filterNavigation', () => {
  const navigation = {
    tabs: [
      { href: '/', label: 'Inicio' },
      { href: '/nueva', label: 'Nueva', flag: 'new-screen' },
    ],
    more: [
      { href: '/fondos', label: 'Fondos' },
      { href: '/otra', label: 'Otra', flag: 'other-screen' },
    ],
  };

  it('hides the sections behind a flag that is off, in the bar and in Más', () => {
    const { tabs, more } = filterNavigation(navigation, new Set());
    expect(tabs.map((item) => item.label)).toEqual(['Inicio']);
    expect(more.map((item) => item.label)).toEqual(['Fondos']);
  });

  it('shows only the sections whose flag is on', () => {
    const { tabs, more } = filterNavigation(navigation, new Set(['new-screen']));
    expect(tabs.map((item) => item.label)).toEqual(['Inicio', 'Nueva']);
    expect(more.map((item) => item.label)).toEqual(['Fondos']);
  });

  it('is what navigationFor applies, so the sections that have no flag do not change', () => {
    expect(navigationFor('TREASURER', new Set()).tabs).toHaveLength(4);
  });
});

describe('la leyenda del sobre', () => {
  const on = new Set(['church-details', 'legal-texts', 'envelope-legend']);

  it('la ve el tesorero en el grupo de la iglesia solo con el flag envelope-legend', () => {
    const labels = (enabled: ReadonlySet<string>) => navigationFor('TREASURER', enabled).more.map((item) => item.label);

    expect(labels(new Set(['church-details', 'legal-texts']))).not.toContain('Leyenda del sobre');
    expect(labels(on).slice(-4)).toEqual(['Datos de la iglesia', 'Textos legales', 'Leyenda del sobre', 'Bitácora']);
    expect(navigationFor('TREASURER', on).more.find((item) => item.label === 'Leyenda del sobre')).toMatchObject({
      href: '/leyenda',
      group: 'La iglesia',
      flag: 'envelope-legend',
    });
  });

  it('no la ve el pastor, ni con el flag encendido', () => {
    expect(navigationFor('PASTOR', on).more.map((item) => item.label)).not.toContain('Leyenda del sobre');
  });
});

describe('Sin enviar en el menú (issue 442)', () => {
  it('el tesorero lo ve primero en Más solo con el flag offline-mode', () => {
    const off = navigationFor('TREASURER', new Set()).more.map((item) => item.label);
    const on = navigationFor('TREASURER', new Set(['offline-mode'])).more;

    expect(off).not.toContain('Sin enviar');
    expect(on[0]).toMatchObject({ label: 'Sin enviar', href: '/sin-enviar', icon: 'unsent', flag: 'offline-mode' });
  });

  it('el pastor nunca lo ve', () => {
    const items = navigationFor('PASTOR', new Set(['offline-mode']));

    expect([...items.tabs, ...items.more].map((item) => item.href)).not.toContain('/sin-enviar');
  });
});
