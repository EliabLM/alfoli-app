import { describe, expect, it } from 'vitest';
import { planNewChurch } from './church';

const validInput = {
  churchName: '  Iglesia Monte de Prueba ',
  treasurer: { name: ' Ana Prueba ', email: ' Tesoreria@Ejemplo.TEST ', password: 'clave-segura-123' },
};

describe('planNewChurch', () => {
  it('plans the church, its treasurer and the initial catalogs', () => {
    expect(planNewChurch(validInput)).toEqual({
      ok: true,
      plan: {
        churchName: 'Iglesia Monte de Prueba',
        treasurer: { name: 'Ana Prueba', email: 'tesoreria@ejemplo.test', password: 'clave-segura-123' },
        funds: [
          { name: 'General', kind: 'GENERAL' },
          { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' },
        ],
        ministries: [
          { name: 'Administración', kind: 'ADMINISTRATION' },
        ],
        accounts: [
          { name: 'Efectivo', kind: 'CASH' },
          { name: 'Nequi del tesorero', kind: 'REGULAR' },
        ],
        lineItems: [
          { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', type: 'TRANSFER' },
          { name: 'Nómina', kind: 'PAYROLL', type: 'PAYMENT' },
          { name: 'Otros gastos', kind: 'OTHER_EXPENSES', type: 'PAYMENT' },
        ],
      },
    });
  });

  it('rejects an empty church name, an invalid email and a short password', () => {
    const result = planNewChurch({
      churchName: '   ',
      treasurer: { name: '', email: 'sin-arroba', password: 'corta' },
    });

    expect(result).toEqual({
      ok: false,
      errors: [
        'Falta el nombre de la iglesia.',
        'Escriba su nombre.',
        'El correo del tesorero no es válido.',
        'La clave debe tener al menos 8 caracteres.',
      ],
    });
  });

  it('applies the rule of the name to the treasurer', () => {
    const withName = (name: string) => planNewChurch({ ...validInput, treasurer: { ...validInput.treasurer, name } });

    expect(withName('Ana 2')).toEqual({ ok: false, errors: ['El nombre no puede llevar números.'] });
    expect(withName('  Rosa   D’Alessandro ')).toMatchObject({ plan: { treasurer: { name: "Rosa D'Alessandro" } } });
  });

  it('rejects a password longer than Better Auth accepts at sign in', () => {
    const result = planNewChurch({
      ...validInput,
      treasurer: { ...validInput.treasurer, password: 'x'.repeat(129) },
    });

    expect(result).toEqual({ ok: false, errors: ['La clave debe tener como máximo 128 caracteres.'] });
  });

  it('accepts a password of exactly 128 characters', () => {
    const result = planNewChurch({
      ...validInput,
      treasurer: { ...validInput.treasurer, password: 'x'.repeat(128) },
    });

    expect(result.ok).toBe(true);
  });
});
