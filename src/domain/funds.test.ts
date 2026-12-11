import { describe, expect, it } from 'vitest';
import {
  planFundActive,
  planFundDeletion,
  planFundRename,
  planFundRestricted,
  planNewFund,
  type Fund,
} from './funds';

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
      openingBalance: null,
    });
  });

  it('takes the balance the fund already had on paper, in whole pesos (issue 172)', () => {
    expect(planNewFund(funds, { name: 'Misiones', openingBalance: '200.000' })).toMatchObject({ ok: true, openingBalance: 20_000_000n });
  });

  it('takes an empty or zero opening balance as none', () => {
    expect(planNewFund(funds, { name: 'Misiones', openingBalance: '  ' })).toMatchObject({ ok: true, openingBalance: null });
    expect(planNewFund(funds, { name: 'Misiones', openingBalance: '0' })).toMatchObject({ ok: true, openingBalance: null });
  });

  it('rejects an opening balance that is not whole pesos', () => {
    expect(planNewFund(funds, { name: 'Misiones', openingBalance: '10,5' })).toEqual({
      ok: false,
      errors: ['El saldo inicial debe ser en pesos enteros, como 150.000.'],
    });
    expect(planNewFund(funds, { name: 'Misiones', openingBalance: '-100' })).toMatchObject({ ok: false });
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
      errors: ['Ya hay un fondo con ese nombre. Use otro.'],
    });
    expect(planNewFund(withInactive, { name: 'ofrendas' })).toMatchObject({ ok: false });
  });

  it('rejects a name that differs only in its accents, as with the line items', () => {
    const withMissions = [...funds, { ...protemplo, id: 'f-3', name: 'Misiones' }];
    const taken = { ok: false, errors: ['Ya hay un fondo con ese nombre. Use otro.'] };

    expect(planNewFund(withMissions, { name: 'Misíones' })).toEqual(taken);
    expect(planNewFund(withMissions, { name: 'MISIÓNES' })).toEqual(taken);
    expect(planFundRename(withMissions, protemplo.id, 'Misiónes')).toEqual(taken);
    // A fund can be renamed to add or drop its own accent.
    expect(planFundRename(withMissions, 'f-3', 'Misíones')).toMatchObject({ ok: true, after: { name: 'Misíones' } });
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
      errors: ['Ya hay un fondo con ese nombre. Use otro.'],
    });
    expect(planFundRename(funds, protemplo.id, '')).toEqual({ ok: false, errors: ['Falta el nombre del fondo.'] });
  });

  it('rejects a fund that does not exist in the church', () => {
    expect(planFundRename(funds, 'otro', 'Nuevo')).toEqual({ ok: false, errors: ['El fondo no existe.'] });
  });
});

describe('planFundActive', () => {
  it('deactivates a fund and activates it again', () => {
    expect(planFundActive(funds, protemplo.id, false, 0n)).toEqual({
      ok: true,
      before: protemplo,
      after: { ...protemplo, active: false },
    });
    const inactive = { ...protemplo, active: false };
    expect(planFundActive([inactive], inactive.id, true, 0n)).toMatchObject({ ok: true, after: { active: true } });
  });

  it('does not deactivate the Diezmo de diezmos: every reconciliation moves money into it', () => {
    expect(planFundActive(funds, titheOfTithes.id, false, 0n)).toEqual({
      ok: false,
      errors: ['El fondo Diezmo de diezmos no se puede desactivar.'],
    });
  });
});

describe('deactivating a fund with money (issue 172)', () => {
  it('is refused while it holds money, and says how much and what to do', () => {
    expect(planFundActive(funds, protemplo.id, false, 38_600_000n)).toEqual({
      ok: false,
      errors: ['No se puede desactivar: el fondo tiene $386.000. Cuando sus salidas lo dejen en $0, podrá desactivarlo.'],
    });
  });

  it('is refused while it is below zero', () => {
    expect(planFundActive(funds, protemplo.id, false, -5_000_000n)).toEqual({
      ok: false,
      errors: ['No se puede desactivar: el fondo está en −$50.000. Corrija sus salidas hasta dejarlo en $0 y podrá desactivarlo.'],
    });
  });

  it('does not keep a fund with money from being reactivated', () => {
    const inactive = { ...protemplo, active: false };

    expect(planFundActive([inactive], inactive.id, true, 38_600_000n)).toMatchObject({ ok: true });
  });
});

describe('the fund General, where the tithes and the offerings live (issue 162)', () => {
  const general: Fund = { id: 'f-3', name: 'General', kind: 'GENERAL', active: true, restricted: false };
  const all = [...funds, general];

  it('is never deactivated: every tithe and offering is recorded in it', () => {
    expect(planFundActive(all, 'f-3', false, 0n)).toEqual({ ok: false, errors: ['El fondo General no se puede desactivar.'] });
  });

  it('is never deleted', () => {
    expect(planFundDeletion(all, 'f-3', { entryCount: 0 })).toEqual({ ok: false, errors: ['El fondo General no se puede borrar.'] });
  });

  it('can be renamed, because it is found by kind', () => {
    expect(planFundRename(all, 'f-3', 'Fondo de la iglesia')).toMatchObject({ ok: true, after: { kind: 'GENERAL', name: 'Fondo de la iglesia' } });
  });

  it('is not created again: a new fund is a regular one', () => {
    expect(planNewFund(all, { name: 'Diezmos' })).toMatchObject({ ok: true, fund: { kind: 'REGULAR' } });
  });
});

describe('the funds of tithes and of offerings of before, retired when they joined in the fund General (issue 162)', () => {
  const retired: Fund = { id: 'f-4', name: 'Diezmos', kind: 'RETIRED', active: false, restricted: false };
  const all = [...funds, retired];

  it('is not activated again: what were recorded there would not be a tithe nor an offering', () => {
    expect(planFundActive(all, 'f-4', true, 0n)).toEqual({
      ok: false,
      errors: ['El fondo Diezmos se retiró al juntar los diezmos y las ofrendas en el fondo General: no se puede activar.'],
    });
  });

  it('is not deleted: the log still names it', () => {
    expect(planFundDeletion(all, 'f-4', { entryCount: 0 })).toEqual({ ok: false, errors: ['El fondo Diezmos no se puede borrar.'] });
  });
});

describe('planFundRestricted', () => {
  it('marks and unmarks a fund as restricted', () => {
    expect(planFundRestricted(funds, titheOfTithes.id, true)).toEqual({
      ok: true,
      before: titheOfTithes,
      after: { ...titheOfTithes, restricted: true },
    });
    expect(planFundRestricted(funds, protemplo.id, false)).toMatchObject({ ok: true, after: { restricted: false } });
  });

  it('rejects a fund that does not exist in the church', () => {
    expect(planFundRestricted(funds, 'otro', true)).toEqual({ ok: false, errors: ['El fondo no existe.'] });
  });
});

describe('planFundDeletion', () => {
  it('deletes a fund that no entry uses', () => {
    expect(planFundDeletion(funds, protemplo.id, { entryCount: 0 })).toEqual({ ok: true, fund: protemplo });
  });

  it('does not delete a fund with entries, so the ledger keeps no gaps: it can be deactivated', () => {
    expect(planFundDeletion(funds, protemplo.id, { entryCount: 3 })).toEqual({
      ok: false,
      errors: ['El fondo «Protemplo» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
  });

  it('never deletes the Diezmo de diezmos', () => {
    expect(planFundDeletion(funds, titheOfTithes.id, { entryCount: 0 })).toEqual({
      ok: false,
      errors: ['El fondo Diezmo de diezmos no se puede borrar.'],
    });
  });
});

describe('a fund that line items transfer to (issue 163)', () => {
  it('is not deleted: it can be deactivated', () => {
    expect(planFundDeletion(funds, protemplo.id, { entryCount: 0, destinationOf: ['Construcción'] })).toEqual({
      ok: false,
      errors: ['El fondo «Protemplo» es el destino de «Construcción»: no se puede borrar, solo desactivar.'],
    });
    expect(planFundDeletion(funds, protemplo.id, { entryCount: 0, destinationOf: [] })).toMatchObject({ ok: true });
  });
});
