import { describe, expect, it } from 'vitest';
import {
  MAX_CATALOG_NAME_LENGTH,
  planItemActive,
  planItemDeletion,
  planItemRename,
  planNewItem,
  type CatalogItem,
} from './catalog';

const item = (overrides: Partial<CatalogItem> & { id: string; name: string }): CatalogItem => ({
  active: true,
  protected: false,
  ...overrides,
});

const admin = item({ id: 'a', name: 'Administración', protected: true });
const damas = item({ id: 'd', name: 'Damas' });
const old = item({ id: 'o', name: 'Eventos', active: false });
const items = [admin, damas, old];

describe('planNewItem', () => {
  it('cleans the name and creates an active, unprotected item', () => {
    expect(planNewItem('ministerio', items, { name: '  Caballeros   de oro ' })).toEqual({
      ok: true,
      item: { name: 'Caballeros de oro', active: true },
    });
  });

  it('rejects an empty name', () => {
    expect(planNewItem('ministerio', items, { name: '   ' })).toEqual({
      ok: false,
      errors: ['Falta el nombre del ministerio.'],
    });
    expect(planNewItem('rubro', items, { name: '' })).toEqual({ ok: false, errors: ['Escriba el nombre del rubro.'] });
  });

  it('rejects a name that is too long', () => {
    const name = 'x'.repeat(MAX_CATALOG_NAME_LENGTH + 1);
    expect(planNewItem('rubro', items, { name })).toEqual({
      ok: false,
      errors: [`El nombre del rubro debe tener como máximo ${MAX_CATALOG_NAME_LENGTH} caracteres.`],
    });
  });

  it('rejects a repeated name, ignoring case, even if the other item is inactive', () => {
    expect(planNewItem('ministerio', items, { name: 'damas' })).toEqual({
      ok: false,
      errors: ['Ya existe un ministerio con el nombre «Damas».'],
    });
    expect(planNewItem('rubro', items, { name: 'EVENTOS' })).toEqual({
      ok: false,
      errors: ['Ya existe un rubro con el nombre «Eventos».'],
    });
  });
});

describe('planItemRename', () => {
  it('returns the item before and after', () => {
    expect(planItemRename('ministerio', items, 'd', ' Damas  unidas ')).toEqual({
      ok: true,
      before: damas,
      after: { ...damas, name: 'Damas unidas' },
    });
  });

  it('lets an item change only the case of its own name', () => {
    expect(planItemRename('rubro', items, 'd', 'DAMAS')).toMatchObject({ ok: true, after: { name: 'DAMAS' } });
  });

  it('rejects a name another item uses, an invalid name and an unknown item', () => {
    expect(planItemRename('ministerio', items, 'd', 'Eventos')).toMatchObject({ ok: false });
    expect(planItemRename('ministerio', items, 'd', '')).toMatchObject({ ok: false });
    expect(planItemRename('ministerio', items, 'zzz', 'Otro')).toEqual({
      ok: false,
      errors: ['El ministerio no existe.'],
    });
    expect(planItemRename('rubro', items, 'zzz', 'Otro')).toEqual({ ok: false, errors: ['El rubro no existe.'] });
  });

  it('lets a protected item be renamed: it is found by kind, not by name', () => {
    expect(planItemRename('ministerio', items, 'a', 'Gastos generales')).toMatchObject({
      ok: true,
      after: { name: 'Gastos generales', protected: true },
    });
  });
});

describe('planItemActive', () => {
  it('deactivates and reactivates', () => {
    expect(planItemActive('rubro', items, 'd', false)).toMatchObject({ ok: true, after: { active: false } });
    expect(planItemActive('rubro', items, 'o', true)).toMatchObject({ ok: true, after: { active: true } });
  });

  it('never deactivates the protected item', () => {
    expect(planItemActive('ministerio', items, 'a', false)).toEqual({
      ok: false,
      errors: ['El ministerio Administración no se puede desactivar.'],
    });
  });

  it('rejects an unknown item', () => {
    expect(planItemActive('ministerio', items, 'zzz', false)).toEqual({
      ok: false,
      errors: ['El ministerio no existe.'],
    });
  });
});

describe('planItemDeletion', () => {
  it('only deactivates an item a distribution uses (issue 164)', () => {
    expect(planItemDeletion('rubro', items, 'd', { movementCount: 0, distributionCount: 2 })).toEqual({
      ok: false,
      errors: ['El rubro «Damas» está en un reparto: no se puede borrar, solo desactivar.'],
    });
  });

  it('allows deleting an item with no movements', () => {
    expect(planItemDeletion('rubro', items, 'd', { movementCount: 0 })).toEqual({ ok: true, item: damas });
  });

  it('only deactivates an item with movements', () => {
    expect(planItemDeletion('ministerio', items, 'd', { movementCount: 3 })).toEqual({
      ok: false,
      errors: ['El ministerio «Damas» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
    expect(planItemDeletion('rubro', items, 'd', { movementCount: 1 })).toEqual({
      ok: false,
      errors: ['El rubro «Damas» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
  });

  it('never deletes the protected item', () => {
    expect(planItemDeletion('ministerio', items, 'a', { movementCount: 0 })).toEqual({
      ok: false,
      errors: ['El ministerio Administración no se puede borrar.'],
    });
  });

  it('rejects an unknown item', () => {
    expect(planItemDeletion('rubro', items, 'zzz', { movementCount: 0 })).toEqual({
      ok: false,
      errors: ['El rubro no existe.'],
    });
  });
});

describe('a ministry that line items use by default (issue 163)', () => {
  it('is not deleted: it can be deactivated', () => {
    expect(planItemDeletion('ministerio', items, 'd', { movementCount: 0, defaultOf: ['Arriendo', 'Aseo'] })).toEqual({
      ok: false,
      errors: ['El ministerio «Damas» es el ministerio por defecto de «Arriendo», «Aseo»: no se puede borrar, solo desactivar.'],
    });
    expect(planItemDeletion('ministerio', items, 'd', { movementCount: 0, defaultOf: [] })).toMatchObject({ ok: true });
  });
});
