import { afterEach, describe, expect, it, vi } from 'vitest';
import { alfoliContact, LEGAL_CONTACT_VARIABLES, readAlfoliContact } from './legal-contact';

afterEach(() => vi.restoreAllMocks());

const FULL = {
  ALFOLI_LEGAL_ADDRESS: 'Carrera 9 # 8-7',
  ALFOLI_LEGAL_CITY: 'Villa Ejemplo',
  ALFOLI_LEGAL_PHONE: '601 000 0000',
  ALFOLI_LEGAL_EMAIL: 'alfoli@ejemplo.test',
};

describe('the contact of Alfolí', () => {
  it('reads each datum from its ALFOLI_LEGAL_ variable', () => {
    expect(LEGAL_CONTACT_VARIABLES).toEqual({
      address: 'ALFOLI_LEGAL_ADDRESS',
      city: 'ALFOLI_LEGAL_CITY',
      phone: 'ALFOLI_LEGAL_PHONE',
      email: 'ALFOLI_LEGAL_EMAIL',
    });
    expect(readAlfoliContact(FULL)).toEqual({
      contact: { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' },
      missing: [],
    });
  });

  it('trims what it reads and takes a blank value as missing', () => {
    const { contact, missing } = readAlfoliContact({ ...FULL, ALFOLI_LEGAL_PHONE: '   ', ALFOLI_LEGAL_CITY: ' Villa Ejemplo ' });
    expect(contact.phone).toBeNull();
    expect(contact.city).toBe('Villa Ejemplo');
    expect(missing).toEqual(['ALFOLI_LEGAL_PHONE']);
  });

  it('does not fail when the server has none: every datum is empty and the log says which', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(alfoliContact({})).toEqual({ address: null, city: null, phone: null, email: null });
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain('legal_contact_missing');
    for (const name of Object.values(LEGAL_CONTACT_VARIABLES)) expect(line).toContain(name);
  });

  it('does not warn when all four are set', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(alfoliContact(FULL).email).toBe('alfoli@ejemplo.test');
    expect(warn).not.toHaveBeenCalled();
  });
});
