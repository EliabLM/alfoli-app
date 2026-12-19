import { describe, expect, it } from 'vitest';
import {
  outlineOf,
  renderLegalText,
  type AlfoliContact,
  type ChurchLegalData,
  type LegalBlock,
  type LegalFields,
  type PolicyLinks,
  type Segment,
} from './legal-texts';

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

const alfoli: AlfoliContact = { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' };

const links: PolicyLinks = { churchPolicy: 'https://alfoli.example/p/k7m2x9qa3b', alfoliPolicy: 'https://alfoli.example/aviso-de-privacidad' };

const fields: LegalFields = { church, alfoli, links };

const segmentsOf = (blocks: LegalBlock[]): Segment[] =>
  blocks.flatMap((block) => (block.kind === 'list' ? block.items.flat() : block.segments));

const plain = (blocks: LegalBlock[]) =>
  blocks
    .map((block) =>
      block.kind === 'list'
        ? block.items.map((item) => item.map((segment) => segment.text).join('')).join('\n')
        : block.segments.map((segment) => segment.text).join(''),
    )
    .join('\n');

const gapsOf = (blocks: LegalBlock[]) => segmentsOf(blocks).filter((segment) => segment.kind === 'gap').map((segment) => segment.text);

describe('the links to the public policies', () => {
  it('fills the church notice with the address of the policy of that church', () => {
    const blocks = renderLegalText('CHURCH_NOTICE', fields);
    expect(plain(blocks)).toContain('Puede leerla en https://alfoli.example/p/k7m2x9qa3b o pedirla al tesorero.');
    expect(gapsOf(blocks)).toEqual([]);
    expect(segmentsOf(blocks).find((segment) => segment.text === 'https://alfoli.example/p/k7m2x9qa3b')?.href).toBe(
      'https://alfoli.example/p/k7m2x9qa3b',
    );
  });

  it('fills the notice and the terms of Alfolí with the address of its policy', () => {
    expect(plain(renderLegalText('ALFOLI_NOTICE', fields))).toContain('Está en https://alfoli.example/aviso-de-privacidad.');
    expect(plain(renderLegalText('TERMS', fields))).toContain('según su propia política de tratamiento: https://alfoli.example/aviso-de-privacidad.');
    expect(gapsOf(renderLegalText('TERMS', fields))).toEqual([]);
  });

  it('leaves a gap while the public pages are not on', () => {
    const without = { church, alfoli, links: { churchPolicy: null, alfoliPolicy: null } };
    expect(gapsOf(renderLegalText('CHURCH_NOTICE', without))).toEqual(['[por completar: dónde consultar la política]']);
    expect(gapsOf(renderLegalText('ALFOLI_NOTICE', without))).toEqual(['[por completar: enlace a la política de Alfolí]']);
  });
});

describe('the policy of the church', () => {
  const policy = () => renderLegalText('CHURCH_POLICY', fields);

  it('opens with the name of the church and its version', () => {
    expect(policy()[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(plain(policy())).toContain('Política de tratamiento de datos personales de Iglesia Monte de Prueba');
    expect(plain(policy())).toContain('Versión 1. Vigente desde diciembre de 2026.');
  });

  it('has twelve numbered sections', () => {
    const sections = policy().filter((block) => block.kind === 'heading' && block.level === 2);
    expect(sections).toHaveLength(12);
    expect(plain([sections[0]])).toBe('1. Quién es responsable de sus datos');
    expect(plain([sections[11]])).toBe('12. Cambios a esta política');
  });

  it('says who is responsible with the data of the church and only of that church', () => {
    const text = plain(policy());
    expect(text).toContain('Nombre: Iglesia Monte de Prueba');
    expect(text).toContain('NIT 900.000.000-1');
    expect(text).toContain('Ciudad (domicilio): Ciudad de Prueba');
    expect(text).toContain('Dirección: Calle 1 # 2-3');
    expect(text).toContain('Correo: iglesia@ejemplo.test');
    expect(text).toContain('Teléfono: 300 000 0000');
    expect(text).toContain('Representante legal o pastor responsable: Pastor Ejemplo');
    expect(text).toContain('consultas@ejemplo.test');
  });

  it('says where it is published, with the address as a link', () => {
    expect(plain(policy())).toContain('Esta política está disponible en https://alfoli.example/p/k7m2x9qa3b.');
  });

  it('leaves no field of the template unfilled when the data is complete', () => {
    const brackets = segmentsOf(policy()).filter((segment) => /\[[A-ZÁÉÍÓÚ ,]+/.test(segment.text));
    expect(brackets).toEqual([]);
    expect(gapsOf(policy())).toEqual([]);
  });

  it('says the church has no NIT instead of leaving a hole', () => {
    const text = plain(renderLegalText('CHURCH_POLICY', { church: { ...church, nit: null }, alfoli, links }));
    expect(text).toContain('sin NIT');
    expect(text).not.toContain('[NIT');
  });
});

describe('the policy of Alfolí', () => {
  it('names Alfolí as responsible with the contact of the server', () => {
    const text = plain(renderLegalText('ALFOLI_POLICY', fields));
    expect(text).toContain('Política de tratamiento de datos personales de Alfolí');
    expect(text).toContain('Versión 1. Vigente desde diciembre de 2026.');
    expect(text).toContain('Domicilio: Villa Ejemplo');
    expect(text).toContain('Correo: alfoli@ejemplo.test');
    expect(text).toContain('Esta política está publicada en https://alfoli.example/aviso-de-privacidad.');
  });

  it('shows gaps when the server has no contact of Alfolí', () => {
    const blocks = renderLegalText('ALFOLI_POLICY', { church, alfoli: { address: null, city: null, phone: null, email: null }, links });
    expect(gapsOf(blocks)).toEqual(
      expect.arrayContaining(['[por completar: ciudad de Alfolí]', '[por completar: correo de Alfolí]', '[por completar: teléfono de Alfolí]']),
    );
  });
});

describe('the terms without a church', () => {
  it('leave the party as a blank to fill, not as a gap in the data of a church', () => {
    const blocks = renderLegalText('TERMS', { church: null, alfoli, links });
    const text = plain(blocks);
    expect(text).toContain('[nombre de la iglesia]');
    expect(text).toContain('[representante legal o pastor]');
    expect(segmentsOf(blocks).filter((segment) => segment.kind === 'blank').length).toBeGreaterThan(0);
    expect(gapsOf(blocks)).toEqual([]);
  });
});

describe('the index of a text', () => {
  it('lists the twelve sections of a policy with an anchor each', () => {
    const blocks = renderLegalText('CHURCH_POLICY', fields);
    const outline = outlineOf(blocks);
    expect(outline).toHaveLength(12);
    expect(outline[0]).toEqual({ id: 'seccion-1', title: '1. Quién es responsable de sus datos', level: 2 });
    expect(new Set(outline.map((entry) => entry.id)).size).toBe(12);
  });

  it('puts the same anchor on each heading it lists', () => {
    const blocks = renderLegalText('CHURCH_POLICY', fields);
    const anchors = blocks.flatMap((block) => (block.kind === 'heading' && block.anchor ? [block.anchor] : []));
    expect(anchors).toEqual(outlineOf(blocks).map((entry) => entry.id));
  });

  it('lists the parts and the numbered clauses of the terms', () => {
    const outline = outlineOf(renderLegalText('TERMS', fields));
    expect(outline.map((entry) => entry.level).slice(0, 3)).toEqual([2, 3, 3]);
    expect(outline[0].title).toBe('Parte 1. Términos de servicio');
    expect(outline.map((entry) => entry.title)).toContain('15. Aceptación electrónica');
    expect(outline.filter((entry) => entry.level === 2)).toHaveLength(2);
  });
});
