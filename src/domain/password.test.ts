import { describe, expect, it } from 'vitest';
import { planPasswordChange } from './password';

/** The change of password from Perfil (spec #79, stories 11 and 12), with the texts of the Design. */
const change = (current: string, next: string, repeated = next) => planPasswordChange({ current, next, repeated });

describe('planPasswordChange', () => {
  it('accepts the current password, a new one and the same again', () => {
    expect(change('clave-vieja-1', 'clave-nueva-2')).toEqual({ ok: true });
  });

  it('accepts a new password equal to the current one', () => {
    expect(change('clave-vieja-1', 'clave-vieja-1')).toEqual({ ok: true });
  });

  it('asks for the current password', () => {
    expect(change('', 'clave-nueva-2')).toEqual({ ok: false, errors: { current: 'Escriba su clave actual.' } });
  });

  it('takes a new password of 8 to 128 characters', () => {
    expect(change('x', 'a'.repeat(8))).toEqual({ ok: true });
    expect(change('x', 'a'.repeat(128))).toEqual({ ok: true });
    expect(change('x', 'a'.repeat(7))).toEqual({
      ok: false,
      errors: { next: 'La clave nueva debe tener al menos 8 caracteres.' },
    });
    expect(change('x', 'a'.repeat(129))).toEqual({
      ok: false,
      errors: { next: 'La clave nueva puede tener hasta 128 caracteres.' },
    });
  });

  it('rejects a repeated password that is not the same, spaces and capitals included', () => {
    for (const repeated of ['clave-nueva-3', 'Clave-nueva-2', 'clave-nueva-2 ', '']) {
      expect(change('x', 'clave-nueva-2', repeated)).toEqual({
        ok: false,
        errors: { repeated: 'Las dos claves nuevas no son iguales.' },
      });
    }
  });

  it('says what is wrong with each field at once', () => {
    expect(change('', 'corta', 'corto')).toEqual({
      ok: false,
      errors: {
        current: 'Escriba su clave actual.',
        next: 'La clave nueva debe tener al menos 8 caracteres.',
        repeated: 'Las dos claves nuevas no son iguales.',
      },
    });
  });
});
