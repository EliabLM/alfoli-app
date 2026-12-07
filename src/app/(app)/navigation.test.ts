import { describe, expect, it } from 'vitest';
import { isActive, MORE_HREF, navigationFor } from './navigation';

describe('navigationFor', () => {
  it('the treasurer gets Libro · Conciliar · Miembros in the bar and the rest, with Equipo, in Más', () => {
    const { tabs, more } = navigationFor('TREASURER');
    expect(tabs.map((t) => t.label)).toEqual(['Libro', 'Conciliar', 'Miembros']);
    expect(tabs.map((t) => t.href)).toEqual(['/libro', '/conciliacion', '/miembros']);
    expect(more.map((m) => m.label)).toEqual(['Fondos', 'Ministerios', 'Rubros', 'Equipo']);
    expect(more.map((m) => m.href)).toEqual(['/fondos', '/ministerios', '/rubros', '/equipo']);
  });

  it('only lists screens that exist: Bitácora waits for its issue', () => {
    for (const role of ['TREASURER', 'PASTOR'] as const) {
      const { tabs, more } = navigationFor(role);
      expect([...tabs, ...more].map((i) => i.label)).not.toContain('Bitácora');
    }
  });

  it('the pastor gets Libro · Actas in the bar (and Más) and Miembros, Equipo and the catalogs in Más', () => {
    const { tabs, more } = navigationFor('PASTOR');
    expect(tabs.map((t) => t.label)).toEqual(['Libro', 'Actas']);
    expect(tabs.map((t) => t.href)).toEqual(['/libro', '/conciliacion']);
    expect(more.map((m) => m.label)).toEqual(['Miembros', 'Fondos', 'Ministerios', 'Rubros', 'Equipo']);
  });

  it('the pastor is offered no screen that only writes', () => {
    const { tabs, more } = navigationFor('PASTOR');
    const hrefs = [...tabs, ...more].map((i) => i.href);
    expect(hrefs).not.toContain('/libro/nuevo');
    expect(hrefs.every((href) => !/editar|nuevo|invitar/.test(href))).toBe(true);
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

  it('does not confuse paths that only share a prefix', () => {
    expect(isActive('/libros', '/libro')).toBe(false);
  });

  it('exposes the Más path', () => {
    expect(MORE_HREF).toBe('/mas');
  });
});
