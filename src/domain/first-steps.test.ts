import { describe, expect, it } from 'vitest';
import type { ChurchDetailsInput } from './church-details';
import { firstSteps, withInstallStep, type FirstStepsData } from './first-steps';

const FULL: ChurchDetailsInput = {
  name: 'Casa de Oración Ejemplo',
  nit: '',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

const NOTHING: FirstStepsData = {
  hasOpeningBalance: false,
  hasPastorInvitation: false,
  details: { ...FULL, city: '', address: '', phone: '', email: '', representative: '', contact: '' },
  legendDownloaded: false,
};

const DONE: FirstStepsData = { hasOpeningBalance: true, hasPastorInvitation: true, details: FULL, legendDownloaded: true };

const doneKeys = (data: FirstStepsData) =>
  firstSteps(data)
    .steps.filter((step) => step.done)
    .map((step) => step.key);

describe('firstSteps', () => {
  it('lista los cuatro pasos en orden, todos sin marcar en una iglesia nueva', () => {
    const result = firstSteps(NOTHING);
    expect(result.steps).toEqual([
      { key: 'openingBalance', done: false },
      { key: 'pastorInvited', done: false },
      { key: 'churchContact', done: false },
      { key: 'legendDownloaded', done: false },
    ]);
    expect(result).toMatchObject({ doneCount: 0, total: 4, percent: 0, allDone: false });
  });

  it('marca el saldo inicial cuando está registrado', () => {
    expect(doneKeys({ ...NOTHING, hasOpeningBalance: true })).toEqual(['openingBalance']);
  });

  it('marca invitar a los pastores cuando hay alguna invitación', () => {
    expect(doneKeys({ ...NOTHING, hasPastorInvitation: true })).toEqual(['pastorInvited']);
  });

  it('marca la leyenda cuando se descargó', () => {
    expect(doneKeys({ ...NOTHING, legendDownloaded: true })).toEqual(['legendDownloaded']);
  });

  it('marca el contacto solo con los datos de la iglesia completos y el contacto para consultas', () => {
    expect(doneKeys({ ...NOTHING, details: FULL })).toEqual(['churchContact']);
    expect(doneKeys({ ...NOTHING, details: { ...FULL, contact: '  ' } })).toEqual([]);
    expect(doneKeys({ ...NOTHING, details: { ...FULL, phone: '' } })).toEqual([]);
    expect(doneKeys({ ...NOTHING, details: { ...FULL, email: 'sin-arroba' } })).toEqual([]);
  });

  it('el contacto no pide el NIT', () => {
    expect(doneKeys({ ...NOTHING, details: { ...FULL, nit: '' } })).toEqual(['churchContact']);
  });

  it('con dos pasos hechos va a la mitad', () => {
    const result = firstSteps({ ...NOTHING, hasOpeningBalance: true, legendDownloaded: true });
    expect(result).toMatchObject({ doneCount: 2, total: 4, percent: 50, allDone: false });
  });

  it('con los cuatro hechos está completa', () => {
    expect(firstSteps(DONE)).toMatchObject({ doneCount: 4, total: 4, percent: 100, allDone: true });
  });
});

describe('withInstallStep', () => {
  const base = () => firstSteps({ ...NOTHING, hasOpeningBalance: true, hasPastorInvitation: true });

  it('agrega al final el paso de instalar, sin marcar si la app no corre instalada', () => {
    const result = withInstallStep(base(), false);
    expect(result.steps.map((step) => [step.key, step.done])).toEqual([
      ['openingBalance', true],
      ['pastorInvited', true],
      ['churchContact', false],
      ['legendDownloaded', false],
      ['appInstalled', false],
    ]);
    expect(result).toMatchObject({ doneCount: 2, total: 5, percent: 40, allDone: false });
  });

  it('marca el paso cuando la app corre instalada y recalcula el avance', () => {
    const result = withInstallStep(base(), true);
    expect(result.steps.at(-1)).toEqual({ key: 'appInstalled', done: true });
    expect(result).toMatchObject({ doneCount: 3, total: 5, percent: 60, allDone: false });
  });

  it('solo está lista la guía cuando los cinco pasos están hechos', () => {
    expect(withInstallStep(firstSteps(DONE), false).allDone).toBe(false);
    expect(withInstallStep(firstSteps(DONE), true)).toMatchObject({ doneCount: 5, total: 5, percent: 100, allDone: true });
  });

  it('no cambia la guía que se le pasó', () => {
    const view = base();
    withInstallStep(view, true);
    expect(view.steps).toHaveLength(4);
  });
});
