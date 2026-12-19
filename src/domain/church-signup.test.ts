import { describe, expect, it } from 'vitest';
import { planChurchSignup, UNCHECKED_MESSAGE, type ChurchSignupInput } from './church-signup';

const valid: ChurchSignupInput = {
  church: {
    name: ' Casa de Oración Ejemplo ',
    nit: '',
    city: 'Ciudad de Prueba',
    address: 'Calle 1 # 2-3',
    phone: '300 000 0000',
    email: 'iglesia@ejemplo.test',
    representative: 'Pastor Ejemplo',
  },
  treasurer: { name: 'Ana Prueba', email: ' Ana@Ejemplo.test ', password: 'clave-segura-123' },
  accepted: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'],
};

describe('planChurchSignup', () => {
  it('accepts a complete registration, with no NIT, and carries the three texts and the declaration', () => {
    const plan = planChurchSignup(valid);

    expect(plan).toMatchObject({ ok: true, types: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'], representsChurch: true });
    if (!plan.ok) return;
    expect(plan.church.details).toMatchObject({ nit: '', city: 'Ciudad de Prueba', representative: 'Pastor Ejemplo', contact: '' });
    expect(plan.church.treasurer.name).toBe('Ana Prueba');
  });

  it('marks each text that was not checked and says what is missing', () => {
    const plan = planChurchSignup({ ...valid, accepted: ['TERMS', 'CHURCH_NOTICE'] });

    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.fields).toEqual({ ALFOLI_NOTICE: UNCHECKED_MESSAGE });
    expect(plan.errors).toEqual(['Falta marcar: Aviso de privacidad de Alfolí.']);
  });

  it('rejects a registration with no text checked, one field per text', () => {
    const plan = planChurchSignup({ ...valid, accepted: [] });

    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(Object.keys(plan.fields).sort()).toEqual(['ALFOLI_NOTICE', 'CHURCH_NOTICE', 'TERMS']);
  });

  it('asks for the data of the church that the texts are filled with', () => {
    const plan = planChurchSignup({ ...valid, church: { ...valid.church, city: '', representative: ' ' } });

    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.errors).toEqual(['Escriba la ciudad de la iglesia.', 'Escriba el representante legal o pastor responsable.']);
  });

  it('reports the data problems and the unchecked texts together', () => {
    const plan = planChurchSignup({ ...valid, treasurer: { ...valid.treasurer, password: 'corta' }, accepted: ['TERMS'] });

    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.errors).toEqual([
      'La clave debe tener al menos 8 caracteres.',
      'Falta marcar: Aviso de privacidad de Alfolí; Aviso de privacidad de la iglesia.',
    ]);
  });

  it('keeps the NIT when it is given', () => {
    const plan = planChurchSignup({ ...valid, church: { ...valid.church, nit: '900.123.456-7' } });

    expect(plan.ok && plan.church.details?.nit).toBe('900.123.456-7');
  });
});
