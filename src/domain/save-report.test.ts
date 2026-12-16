import { describe, expect, it } from 'vitest';
import { MAX_REPORTS, parseSaveReports, type SaveReport } from './save-report';

const REPORT: SaveReport = { at: '2026-12-16T17:40:00.000Z', form: 'income', ms: 20_000, outcome: 'expired' };

describe('el registro de un guardado que no terminó bien (issue 338)', () => {
  it('acepta la hora, el formulario, la duración y cómo terminó', () => {
    const reports: SaveReport[] = [REPORT, { ...REPORT, form: 'expense', ms: 0, outcome: 'failed' }, { ...REPORT, outcome: 'unshown' }];

    expect(parseSaveReports(reports)).toEqual(reports);
  });

  it('deja por fuera solo el de un formulario que ya no existe (issue 335)', () => {
    const last: SaveReport = { ...REPORT, form: 'expense' };

    expect(parseSaveReports([REPORT, { ...REPORT, form: 'retired-form' }, last])).toEqual([REPORT, last]);
    expect(parseSaveReports([REPORT, { ...REPORT, form: 'retired-form', concept: 'Diezmo inventado' }])).toBeNull();
  });

  it.each([
    ['algo que no es una lista', REPORT],
    ['una lista vacía', []],
    ['más de los que caben en un envío', Array.from({ length: MAX_REPORTS + 1 }, () => REPORT)],
    ['un dato de más', [{ ...REPORT, concept: 'Diezmo inventado' }]],
    ['un dato de menos', [{ at: REPORT.at, form: REPORT.form, ms: REPORT.ms }]],
    ['un formulario desconocido', [{ ...REPORT, form: 'Marta Inventada' }]],
    ['un final desconocido', [{ ...REPORT, outcome: 'ok' }]],
    ['una hora con otro texto', [{ ...REPORT, at: 'ayer' }]],
    ['una hora en otro formato', [{ ...REPORT, at: '2026-12-16' }]],
    ['una duración con decimales', [{ ...REPORT, ms: 1.5 }]],
    ['una duración negativa', [{ ...REPORT, ms: -1 }]],
    ['una duración de más de un día', [{ ...REPORT, ms: 86_400_001 }]],
    ['una duración en texto', [{ ...REPORT, ms: '20000' }]],
    ['un elemento vacío', [null]],
    ['una propiedad heredada como formulario', [{ ...REPORT, form: 'toString' }]],
  ])('rechaza %s', (_, value) => {
    expect(parseSaveReports(value)).toBeNull();
  });
});
