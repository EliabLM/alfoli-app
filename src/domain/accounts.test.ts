import { describe, expect, it } from 'vitest';
import { cashAccount, channelOf, firstDigitalAccount, type MoneyAccount } from './accounts';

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
