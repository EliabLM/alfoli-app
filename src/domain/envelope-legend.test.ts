import { describe, expect, it } from 'vitest';
import {
  isLegendKind,
  legendFileName,
  legendText,
  LEGEND_KINDS,
  renderEnvelopeLegend,
  type EnvelopeLegend,
  type LegendFields,
} from './envelope-legend';
import type { ChurchLegalData } from './legal-texts';

const church: ChurchLegalData = {
  name: 'Iglesia Monte de Prueba',
  nit: '900.000.000-1',
  city: 'Ciudad de Prueba',
  address: 'Calle 1 # 2-3',
  phone: '300 000 0000',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'consultas@ejemplo.test',
};

const fields: LegendFields = { church, policyUrl: 'https://alfoli.example/p/k7m2x9qa3b' };

const lineTexts = (legend: EnvelopeLegend) => legend.lines.map((line) => line.map((segment) => segment.text).join(''));

const gapsOf = (legend: EnvelopeLegend) =>
  legend.lines.flatMap((line) => line.filter((segment) => segment.kind === 'gap').map((segment) => segment.text));

describe('the kinds of legend', () => {
  it('are the envelope and the stamp', () => {
    expect(LEGEND_KINDS).toEqual(['ENVELOPE', 'STAMP']);
    expect(isLegendKind('ENVELOPE')).toBe(true);
    expect(isLegendKind('STAMP')).toBe(true);
    expect(isLegendKind('envelope')).toBe(false);
    expect(isLegendKind('')).toBe(false);
  });
});

describe('the legend for the envelope', () => {
  const legend = () => renderEnvelopeLegend('ENVELOPE', fields);

  it('has the six lines of the spec', () => {
    expect(legend().lines).toHaveLength(6);
  });

  it('names the church, its NIT and its city and says what the data is used for', () => {
    expect(lineTexts(legend())[0]).toBe(
      'Iglesia Monte de Prueba, NIT 900.000.000-1, Ciudad de Prueba, usará su nombre y sus diezmos y ofrendas (monto y fecha) solo para su contabilidad, en la app Alfolí.',
    );
  });

  it('says it is sensitive data and that authorizing is voluntary', () => {
    expect(lineTexts(legend())[1]).toBe(
      'Son datos sensibles: revelan sus creencias. Autorizar es voluntario; si no marca, su aporte se recibe igual y se registra sin su nombre.',
    );
  });

  it('says who sees the data, the rights and the minors', () => {
    const lines = lineTexts(legend());
    expect(lines[2]).toBe('Solo los ven el tesorero y los pastores. No se entregan a terceros sin su permiso.');
    expect(lines[3]).toBe('Puede conocer, corregir y pedir borrar sus datos, y retirar este permiso.');
    expect(lines[5]).toBe('Menores de 18 años: no marquen; su aporte se registra sin nombre.');
  });

  it('gives the contact, the phone and the public address of the policy without the scheme', () => {
    expect(lineTexts(legend())[4]).toBe('Consultas: consultas@ejemplo.test, tel. 300 000 0000. Política completa: alfoli.example/p/k7m2x9qa3b.');
  });

  it('closes with the box, the name, the signature and the date', () => {
    expect(legend().signature).toBe('[ ] Autorizo     Nombre: ______________________   Firma: ______________   Fecha: ________');
  });

  it('leaves out the NIT of a church that has none', () => {
    const text = lineTexts(renderEnvelopeLegend('ENVELOPE', { ...fields, church: { ...church, nit: null } }))[0];
    expect(text.startsWith('Iglesia Monte de Prueba, Ciudad de Prueba, usará')).toBe(true);
  });
});

describe('the legend for the stamp', () => {
  const legend = () => renderEnvelopeLegend('STAMP', fields);

  it('has the three lines of text of the spec, and the box is the fourth', () => {
    expect(lineTexts(legend())).toEqual([
      'Iglesia Monte de Prueba usará su nombre, diezmos y ofrendas solo para su contabilidad (app Alfolí). Son datos sensibles: autorizar es voluntario; si no marca, se registra sin nombre.',
      'Solo los ven tesorero y pastores; no van a terceros. Puede conocer, corregir, pedir borrar y retirar el permiso.',
      'Consultas: consultas@ejemplo.test, tel. 300 000 0000. Política: alfoli.example/p/k7m2x9qa3b. Menores de 18: no marquen.',
    ]);
  });

  it('closes with a shorter box, name, signature and date', () => {
    expect(legend().signature).toBe('[ ] Autorizo   Nombre: ____________  Firma: ____________  Fecha: ______');
  });
});

describe('a church that has not filled in its contact', () => {
  const noContact = { ...fields, church: { ...church, contact: null } };

  it('leaves the line of queries incomplete with a gap and says so', () => {
    const legend = renderEnvelopeLegend('ENVELOPE', noContact);
    expect(legend.missingContact).toBe(true);
    expect(gapsOf(legend)).toEqual(['[por completar: contacto para consultas]']);
    expect(lineTexts(legend)[4]).toBe('Consultas: [por completar: contacto para consultas], tel. 300 000 0000. Política completa: alfoli.example/p/k7m2x9qa3b.');
  });

  it('does the same in the stamp', () => {
    const legend = renderEnvelopeLegend('STAMP', noContact);
    expect(legend.missingContact).toBe(true);
    expect(gapsOf(legend)).toEqual(['[por completar: contacto para consultas]']);
  });

  it('does not use the email of the church in its place', () => {
    expect(lineTexts(renderEnvelopeLegend('ENVELOPE', noContact)).join('\n')).not.toContain('iglesia@ejemplo.test');
  });

  it('does not count as missing when the contact is there', () => {
    expect(renderEnvelopeLegend('ENVELOPE', fields).missingContact).toBe(false);
    expect(gapsOf(renderEnvelopeLegend('ENVELOPE', fields))).toEqual([]);
  });
});

describe('the data that may be missing', () => {
  it('shows a gap for the city, the phone and the address of the policy', () => {
    const legend = renderEnvelopeLegend('ENVELOPE', { church: { ...church, city: null, phone: null }, policyUrl: null });
    expect(gapsOf(legend)).toEqual([
      '[por completar: ciudad de la iglesia]',
      '[por completar: teléfono de la iglesia]',
      '[por completar: dirección de la política]',
    ]);
  });
});

describe('the text to download', () => {
  it('is the lines and the signature, one per line, with no marks', () => {
    const text = legendText(renderEnvelopeLegend('ENVELOPE', fields));
    const lines = text.split('\n');
    expect(lines).toHaveLength(8);
    expect(lines[0].startsWith('Iglesia Monte de Prueba, NIT 900.000.000-1')).toBe(true);
    expect(lines[6]).toBe('');
    expect(lines[7]).toBe('[ ] Autorizo     Nombre: ______________________   Firma: ______________   Fecha: ________');
    expect(text.endsWith('\n')).toBe(false);
  });

  it('carries the gaps as they are read on screen', () => {
    const text = legendText(renderEnvelopeLegend('STAMP', { church: { ...church, contact: null }, policyUrl: fields.policyUrl }));
    expect(text).toContain('[por completar: contacto para consultas]');
  });
});

describe('the name of the file', () => {
  it('says the kind and the church', () => {
    expect(legendFileName('ENVELOPE', 'Iglesia Monte de Prueba')).toBe('leyenda-sobre-Iglesia-Monte-de-Prueba.txt');
    expect(legendFileName('STAMP', 'Iglesia Monte de Prueba')).toBe('leyenda-sello-Iglesia-Monte-de-Prueba.txt');
  });

  it('does not let the name of the church break the file name', () => {
    expect(legendFileName('ENVELOPE', 'Iglesia: "Sión" / Norte')).toBe('leyenda-sobre-Iglesia-Sión-Norte.txt');
    expect(legendFileName('STAMP', '///')).toBe('leyenda-sello-Iglesia.txt');
  });
});
