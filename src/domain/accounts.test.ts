import { describe, expect, it } from 'vitest';
import {
  cashAccount,
  channelOf,
  firstDigitalAccount,
  planAccountActive,
  planAccountRename,
  planNewAccount,
  type MoneyAccount,
} from './accounts';

const account = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const cash = account('a-ef', 'Efectivo', { kind: 'CASH' });
const treasurerNequi = account('a-nt', 'Nequi del tesorero');
const pastorNequi = account('a-np', 'Nequi del pastor');

describe('the channel of an account, while both live (until issue 161)', () => {
  it('is cash for Efectivo and a transfer for any other account, told by its kind and not by its name', () => {
    expect(channelOf(cash)).toBe('CASH');
    expect(channelOf(treasurerNequi)).toBe('TRANSFER');
    expect(channelOf(pastorNequi)).toBe('TRANSFER');
    expect(channelOf(account('a-x', 'Efectivo de la caja'))).toBe('TRANSFER');
  });
});

describe('the accounts a new entry proposes', () => {
  it('proposes Efectivo, the account every church has, wherever it is in the list', () => {
    expect(cashAccount([pastorNequi, treasurerNequi, cash])).toBe(cash);
  });

  it('proposes for a transfer the first active account that is not Efectivo (spec 155: «Nequi del tesorero»)', () => {
    expect(firstDigitalAccount([cash, treasurerNequi, pastorNequi])).toBe(treasurerNequi);
    expect(firstDigitalAccount([cash, { ...treasurerNequi, active: false }, pastorNequi])).toBe(pastorNequi);
  });

  it('has none to propose without an active digital account', () => {
    expect(firstDigitalAccount([cash, { ...treasurerNequi, active: false }])).toBeNull();
    expect(cashAccount([treasurerNequi])).toBeNull();
  });
});

const savings = account('a-ah', 'Cuenta de ahorros', { active: false });
const catalog = [cash, treasurerNequi, pastorNequi, savings];
const refused = (error: string) => ({ ok: false, errors: [error] });

describe('a new account (issue 160)', () => {
  it('is an active digital account with its name, without extra spaces', () => {
    expect(planNewAccount(catalog, { name: '  Nequi   de la iglesia ' })).toEqual({
      ok: true,
      account: { name: 'Nequi de la iglesia', kind: 'REGULAR', active: true },
    });
  });

  it('needs a name', () => {
    expect(planNewAccount(catalog, { name: '   ' })).toEqual(refused('Escriba el nombre de la cuenta.'));
  });

  it('takes a name of up to 60 characters', () => {
    expect(planNewAccount(catalog, { name: 'a'.repeat(60) }).ok).toBe(true);
    expect(planNewAccount(catalog, { name: 'a'.repeat(61) })).toEqual(refused('El nombre de la cuenta debe tener como máximo 60 caracteres.'));
  });

  it.each(['Nequi del pastor', 'nequi del PASTOR', 'Néqui dél  pastor'])('does not repeat a name, whatever the capitals or accents: «%s»', (name) => {
    expect(planNewAccount(catalog, { name })).toEqual(refused('Ya hay una cuenta «Nequi del pastor». Use otro nombre.'));
  });

  it('asks to reactivate the deactivated account with that name instead of creating another', () => {
    expect(planNewAccount(catalog, { name: 'cuenta de ahorros' })).toEqual(
      refused('Ya hay una cuenta desactivada «Cuenta de ahorros». Reactívela en vez de crear otra.'),
    );
  });
});

describe('renaming an account', () => {
  it('changes only its name', () => {
    expect(planAccountRename(catalog, pastorNequi.id, ' Nequi de la  pastora ')).toEqual({
      ok: true,
      before: pastorNequi,
      after: { ...pastorNequi, name: 'Nequi de la pastora' },
    });
  });

  it('lets an account change the capitals or accents of its own name', () => {
    expect(planAccountRename(catalog, pastorNequi.id, 'NEQUI DEL PASTOR').ok).toBe(true);
  });

  it('does not take the name of another account, deactivated or not', () => {
    expect(planAccountRename(catalog, pastorNequi.id, 'nequi del tesorero')).toEqual(
      refused('Ya hay una cuenta «Nequi del tesorero». Use otro nombre.'),
    );
    expect(planAccountRename(catalog, pastorNequi.id, 'Cuenta de ahorros')).toEqual(refused('Ya hay una cuenta «Cuenta de ahorros». Use otro nombre.'));
  });

  it('needs a name', () => {
    expect(planAccountRename(catalog, pastorNequi.id, '')).toEqual(refused('Escriba el nombre de la cuenta.'));
  });

  it('does not rename Efectivo, told by its kind', () => {
    expect(planAccountRename(catalog, cash.id, 'Caja')).toEqual(refused('La cuenta Efectivo no se renombra.'));
  });

  it('refuses an account that is not there, as one of another church', () => {
    expect(planAccountRename(catalog, 'otra', 'Caja')).toEqual(refused('La cuenta no existe.'));
  });
});

describe('deactivating and reactivating an account', () => {
  it('deactivates an account with a balance of zero', () => {
    expect(planAccountActive(catalog, pastorNequi.id, false, 0n)).toEqual({
      ok: true,
      before: pastorNequi,
      after: { ...pastorNequi, active: false },
    });
  });

  it('does not deactivate an account that holds money, and says what to do', () => {
    expect(planAccountActive(catalog, pastorNequi.id, false, 64_000_000n)).toEqual(
      refused('No se puede desactivar: tiene $640.000. Trasládelo primero a otra cuenta.'),
    );
  });

  it('does not deactivate an account below zero either', () => {
    expect(planAccountActive(catalog, pastorNequi.id, false, -6_000_000n)).toEqual(
      refused('No se puede desactivar: está en −$60.000. Pásele plata de otra cuenta hasta dejarla en cero.'),
    );
  });

  it.each([0n, 64_000_000n])('never deactivates Efectivo (balance %s)', (balance) => {
    expect(planAccountActive(catalog, cash.id, false, balance)).toEqual(refused('La cuenta Efectivo no se desactiva.'));
  });

  it('reactivates a deactivated account, whatever it holds', () => {
    expect(planAccountActive(catalog, savings.id, true, 5_000_000n)).toEqual({ ok: true, before: savings, after: { ...savings, active: true } });
  });

  it('refuses an account that is not there', () => {
    expect(planAccountActive(catalog, 'otra', false, 0n)).toEqual(refused('La cuenta no existe.'));
  });
});
