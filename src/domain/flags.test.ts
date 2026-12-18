import { describe, expect, it } from 'vitest';
import { isDeclared, planFlagChange, resolveFlag, visibleByFlag, type FlagRegistry } from './flags';

const registry = {
  'new-screen': { description: 'Pantalla nueva de prueba', scope: 'church' },
  'public-page': { description: 'Página pública de prueba', scope: 'public' },
} as const satisfies FlagRegistry;

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';

describe('isDeclared', () => {
  it('knows the keys of the registry and nothing else', () => {
    expect(isDeclared(registry, 'new-screen')).toBe(true);
    expect(isDeclared(registry, 'public-page')).toBe(true);
    expect(isDeclared(registry, 'other')).toBe(false);
    expect(isDeclared(registry, 'toString')).toBe(false);
  });
});

describe('resolveFlag', () => {
  it('is off when neither level says anything', () => {
    expect(resolveFlag(registry, 'new-screen', {})).toBe(false);
    expect(resolveFlag(registry, 'new-screen', { general: null, church: null })).toBe(false);
  });

  it('takes the general value when the church has none', () => {
    expect(resolveFlag(registry, 'new-screen', { general: true })).toBe(true);
    expect(resolveFlag(registry, 'new-screen', { general: true, church: null })).toBe(true);
    expect(resolveFlag(registry, 'new-screen', { general: false })).toBe(false);
  });

  it('lets the church value win over the general one, either way', () => {
    expect(resolveFlag(registry, 'new-screen', { general: false, church: true })).toBe(true);
    expect(resolveFlag(registry, 'new-screen', { general: true, church: false })).toBe(false);
    expect(resolveFlag(registry, 'new-screen', { church: true })).toBe(true);
  });

  it('reads only the general value of a public flag', () => {
    expect(resolveFlag(registry, 'public-page', { general: true, church: false })).toBe(true);
    expect(resolveFlag(registry, 'public-page', { general: false, church: true })).toBe(false);
    expect(resolveFlag(registry, 'public-page', {})).toBe(false);
  });

  it('is off for a key that is not declared, whatever the values say', () => {
    expect(resolveFlag(registry, 'other', { general: true, church: true })).toBe(false);
  });
});

describe('planFlagChange', () => {
  it('plans a general change with the operator trimmed', () => {
    expect(planFlagChange(registry, { key: 'new-screen', enabled: true, operator: '  ops  ' })).toEqual({
      ok: true,
      change: { key: 'new-screen', enabled: true, churchId: null, operator: 'ops' },
    });
  });

  it('plans a change for one church', () => {
    expect(planFlagChange(registry, { key: 'new-screen', enabled: false, churchId: CHURCH_ID, operator: 'ops' })).toEqual({
      ok: true,
      change: { key: 'new-screen', enabled: false, churchId: CHURCH_ID, operator: 'ops' },
    });
  });

  it('plans a general change for a public flag', () => {
    expect(planFlagChange(registry, { key: 'public-page', enabled: true, operator: 'ops' })).toMatchObject({ ok: true });
  });

  it('rejects a key that is not in the registry and names the ones that are', () => {
    expect(planFlagChange(registry, { key: 'typo', enabled: true, operator: 'ops' })).toEqual({
      ok: false,
      errors: ['La función «typo» no existe. Las que hay: new-screen, public-page.'],
    });
  });

  it('says so when the registry is empty', () => {
    expect(planFlagChange({}, { key: 'typo', enabled: true, operator: 'ops' })).toEqual({
      ok: false,
      errors: ['La función «typo» no existe. Todavía no hay funciones declaradas.'],
    });
  });

  it('rejects a church value for a public flag', () => {
    expect(planFlagChange(registry, { key: 'public-page', enabled: true, churchId: CHURCH_ID, operator: 'ops' })).toEqual({
      ok: false,
      errors: ['La función «public-page» es pública: no tiene iglesia, solo valor general.'],
    });
  });

  it('rejects a change without an operator', () => {
    expect(planFlagChange(registry, { key: 'new-screen', enabled: true, operator: '   ' })).toEqual({
      ok: false,
      errors: ['Falta quién hace el cambio.'],
    });
  });

  it('rejects an operator that is too long', () => {
    expect(planFlagChange(registry, { key: 'new-screen', enabled: true, operator: 'x'.repeat(61) })).toEqual({
      ok: false,
      errors: ['Quién hace el cambio no puede pasar de 60 caracteres.'],
    });
  });

  it('reports every problem at once', () => {
    const result = planFlagChange(registry, { key: 'typo', enabled: true, operator: '' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toHaveLength(2);
  });
});

describe('visibleByFlag', () => {
  const items = [{ name: 'Always' }, { name: 'Flagged', flag: 'new-screen' }, { name: 'Other', flag: 'other' }];

  it('hides what is behind a flag that is not on', () => {
    expect(visibleByFlag(items, new Set()).map((item) => item.name)).toEqual(['Always']);
  });

  it('shows what is behind a flag that is on', () => {
    expect(visibleByFlag(items, new Set(['new-screen'])).map((item) => item.name)).toEqual(['Always', 'Flagged']);
  });
});
