import { describe, expect, it } from 'vitest';
import {
  IN_REVIEW_MESSAGE,
  WITHDRAWN_MESSAGE,
  lacksContact,
  planChurchDetails,
  purgeDate,
  writeRejection,
  type ChurchDetailsInput,
} from './church-details';

const FULL: ChurchDetailsInput = {
  name: 'Casa de Oración Ejemplo',
  nit: '900.123.456-7',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

describe('planChurchDetails', () => {
  it('acepta los datos completos y los devuelve limpios', () => {
    const result = planChurchDetails({ ...FULL, name: '  Casa de Oración   Ejemplo ', city: ' Pereira ' });

    expect(result).toEqual({ ok: true, details: FULL });
  });

  it('deja el NIT y el contacto en nulo cuando vienen vacíos', () => {
    const result = planChurchDetails({ ...FULL, nit: '   ', contact: '' });

    expect(result).toEqual({ ok: true, details: { ...FULL, nit: null, contact: null } });
  });

  it.each([
    ['name', 'Escriba el nombre de la iglesia.'],
    ['city', 'Escriba la ciudad de la iglesia.'],
    ['address', 'Escriba la dirección de la iglesia.'],
    ['phone', 'Escriba el teléfono de la iglesia.'],
    ['email', 'Escriba el correo de la iglesia.'],
    ['representative', 'Escriba el representante legal o pastor responsable.'],
  ] as const)('pide %s cuando falta', (field, message) => {
    expect(planChurchDetails({ ...FULL, [field]: '  ' })).toEqual({ ok: false, errors: [message] });
  });

  it('junta todos los errores a la vez', () => {
    const result = planChurchDetails({ ...FULL, city: '', phone: '' });

    expect(result).toEqual({
      ok: false,
      errors: ['Escriba la ciudad de la iglesia.', 'Escriba el teléfono de la iglesia.'],
    });
  });

  it('rechaza un correo mal escrito', () => {
    expect(planChurchDetails({ ...FULL, email: 'iglesia@' })).toEqual({
      ok: false,
      errors: ['Escriba un correo completo, como iglesia@ejemplo.com.'],
    });
  });

  it('rechaza un texto demasiado largo', () => {
    const result = planChurchDetails({ ...FULL, address: 'x'.repeat(201) });

    expect(result).toEqual({ ok: false, errors: ['La dirección puede tener hasta 200 caracteres.'] });
  });
});

describe('writeRejection', () => {
  it('no rechaza a una iglesia activa', () => {
    expect(writeRejection('ACTIVE')).toBeNull();
  });

  it('dice que la iglesia pendiente está en revisión', () => {
    expect(writeRejection('PENDING')).toBe('Su iglesia está en revisión: todavía no puede registrar nada.');
    expect(IN_REVIEW_MESSAGE).toBe('Su iglesia está en revisión: todavía no puede registrar nada.');
  });

  it('dice que la iglesia retirada ya no usa Alfolí', () => {
    expect(writeRejection('WITHDRAWN')).toBe('Esta iglesia ya no usa Alfolí.');
    expect(WITHDRAWN_MESSAGE).toBe('Esta iglesia ya no usa Alfolí.');
  });
});

describe('lacksContact', () => {
  it('avisa cuando no hay contacto para consultas', () => {
    expect(lacksContact({ contact: null })).toBe(true);
  });

  it('no avisa cuando hay contacto', () => {
    expect(lacksContact({ contact: 'tesoreria@ejemplo.test' })).toBe(false);
  });
});

describe('purgeDate', () => {
  it('es el día 30 después del retiro, en hora de Bogotá', () => {
    expect(purgeDate(new Date('2027-01-15T15:00:00-05:00'))).toBe('2027-02-14');
  });

  it('cuenta el día de Bogotá aunque en UTC ya sea el siguiente', () => {
    expect(purgeDate(new Date('2027-01-15T22:30:00-05:00'))).toBe('2027-02-14');
  });

  it('pasa de un año a otro', () => {
    expect(purgeDate(new Date('2026-12-20T09:00:00-05:00'))).toBe('2027-01-19');
  });
});
