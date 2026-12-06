import { describe, expect, it } from 'vitest';
import { planFundRename, planNewFund, type Fund } from './funds';

const titheOfTithes: Fund = {
  id: 'f-1',
  name: 'Diezmo de diezmos',
  kind: 'TITHE_OF_TITHES',
  active: true,
  restricted: false,
};
const protemplo: Fund = { id: 'f-2', name: 'Protemplo', kind: 'REGULAR', active: true, restricted: true };
const funds = [titheOfTithes, protemplo];

describe('planNewFund', () => {
  it('plans an active, unrestricted fund with the name cleaned up', () => {
    expect(planNewFund(funds, { name: '  Gabinete   infantil ' })).toEqual({
      ok: true,
      fund: { name: 'Gabinete infantil', kind: 'REGULAR', active: true, restricted: false },
    });
  });

  it('can create the fund already restricted', () => {
    expect(planNewFund(funds, { name: 'Misiones', restricted: true })).toMatchObject({
      ok: true,
      fund: { name: 'Misiones', restricted: true },
    });
  });

  it('rejects an empty name', () => {
    expect(planNewFund(funds, { name: '   ' })).toEqual({ ok: false, errors: ['Falta el nombre del fondo.'] });
  });

  it('rejects a name longer than 60 characters', () => {
    expect(planNewFund(funds, { name: 'x'.repeat(61) })).toEqual({
      ok: false,
      errors: ['El nombre del fondo debe tener como máximo 60 caracteres.'],
    });
  });

  it('rejects a name another fund already has, even with other capitals or an inactive fund', () => {
    const withInactive = [...funds, { ...protemplo, id: 'f-3', name: 'Ofrendas', active: false }];

    expect(planNewFund(withInactive, { name: 'PROTEMPLO' })).toEqual({
      ok: false,
      errors: ['Ya existe un fondo con el nombre «Protemplo».'],
    });
    expect(planNewFund(withInactive, { name: 'ofrendas' })).toMatchObject({ ok: false });
  });
});

describe('planFundRename', () => {
  it('gives the fund before and after the new name', () => {
    expect(planFundRename(funds, protemplo.id, ' Pro templo ')).toEqual({
      ok: true,
      before: protemplo,
      after: { ...protemplo, name: 'Pro templo' },
    });
  });

  it('lets the Diezmo de diezmos be renamed: it is known by its kind, not its name', () => {
    expect(planFundRename(funds, titheOfTithes.id, 'Diezmo de alabanzas')).toMatchObject({
      ok: true,
      after: { kind: 'TITHE_OF_TITHES', name: 'Diezmo de alabanzas' },
    });
  });

  it('lets a fund change only the capitals of its own name', () => {
    expect(planFundRename(funds, protemplo.id, 'PROTEMPLO')).toMatchObject({ ok: true, after: { name: 'PROTEMPLO' } });
  });

  it('rejects the name of another fund and an empty name', () => {
    expect(planFundRename(funds, protemplo.id, 'diezmo de diezmos')).toEqual({
      ok: false,
      errors: ['Ya existe un fondo con el nombre «Diezmo de diezmos».'],
    });
    expect(planFundRename(funds, protemplo.id, '')).toEqual({ ok: false, errors: ['Falta el nombre del fondo.'] });
  });

  it('rejects a fund that does not exist in the church', () => {
    expect(planFundRename(funds, 'otro', 'Nuevo')).toEqual({ ok: false, errors: ['El fondo no existe.'] });
  });
});
