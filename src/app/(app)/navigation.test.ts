import { describe, expect, it } from 'vitest';
import { isActive, MORE_HREF, navigationFor } from './navigation';

describe('navigationFor', () => {
  it('the treasurer gets Libro · Conciliar · Miembros in the bar and the rest in Más', () => {
    const { tabs, more } = navigationFor('TREASURER');
    expect(tabs.map((t) => t.label)).toEqual(['Libro', 'Conciliar', 'Miembros']);
    expect(tabs.map((t) => t.href)).toEqual(['/libro', '/conciliacion', '/miembros']);
    expect(more.map((m) => m.label)).toEqual(['Fondos', 'Ministerios', 'Rubros']);
  });

  it('only lists screens that exist: Equipo and Bitácora wait for their issues', () => {
    const { tabs, more } = navigationFor('TREASURER');
    const labels = [...tabs, ...more].map((i) => i.label);
    expect(labels).not.toContain('Equipo');
    expect(labels).not.toContain('Bitácora');
  });

  it('the pastor bar is ready to receive its own tabs (#9): by now only Libro', () => {
    const { tabs, more } = navigationFor('PASTOR');
    expect(tabs.map((t) => t.label)).toEqual(['Libro']);
    expect(more).toEqual([]);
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
