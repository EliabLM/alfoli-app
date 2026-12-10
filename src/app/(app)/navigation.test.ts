import { describe, expect, it } from 'vitest';
import { isActive, MORE_HREF, navigationFor } from './navigation';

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
