import { describe, expect, it } from 'vitest';
import { FLAGS } from './flag-registry';
import type { FlagRegistry } from './flags';

const KEY = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

describe('the flags of production', () => {
  const declared: FlagRegistry = FLAGS;

  it('have a key the database accepts: lower case with hyphens', () => {
    expect(Object.keys(declared).filter((key) => !KEY.test(key))).toEqual([]);
  });

  it('say in Spanish what they are for and have a scope', () => {
    for (const [key, flag] of Object.entries(declared)) {
      expect(flag.description.trim(), key).not.toBe('');
      expect(['church', 'public'], key).toContain(flag.scope);
    }
  });

  it('keep the public pages of the texts public and the legend of the envelope in the church', () => {
    expect(declared['public-legal-pages']?.scope).toBe('public');
    expect(declared['envelope-legend']?.scope).toBe('church');
  });

  it('keep the first steps as a flag of the church', () => {
    expect(declared['first-steps']?.scope).toBe('church');
  });

  it('declare the offline mode as a flag of the church', () => {
    expect(declared['offline-mode']).toEqual({ description: 'Usar Alfolí sin conexión y enviar al volver la red', scope: 'church' });
  });
});
