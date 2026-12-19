import { describe, expect, it } from 'vitest';
import { publicDocument, type PublicDocumentFields } from './public-documents';
import type { LegalBlock, Segment } from './legal-texts';

const fields: PublicDocumentFields = {
  church: {
    name: 'Iglesia Monte de Prueba',
    nit: null,
    city: 'Ciudad de Prueba',
    address: 'Calle 1 # 2-3',
    phone: '300 000 0000',
    email: 'iglesia@ejemplo.test',
    representative: 'Pastor Ejemplo',
    contact: 'consultas@ejemplo.test',
  },
  alfoli: { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' },
  links: { churchPolicy: 'https://alfoli.example/p/k7m2x9qa3b', alfoliPolicy: 'https://alfoli.example/aviso-de-privacidad' },
};

const segmentsOf = (blocks: LegalBlock[]): Segment[] =>
  blocks.flatMap((block) => (block.kind === 'list' ? block.items.flat() : block.segments));

const anchors = (blocks: LegalBlock[]) => blocks.flatMap((block) => (block.kind === 'heading' && block.anchor ? [block.anchor] : []));

describe('the terms', () => {
  const terms = () => publicDocument('TERMS', { ...fields, church: null });

  it('are titled and have the parts and clauses in their index', () => {
    expect(terms().title).toBe('Términos de servicio de Alfolí y contrato de transmisión de datos');
    expect(terms().outline.map((entry) => entry.title)).toContain('Parte 2. Contrato de transmisión de datos personales');
    expect(terms().outline.map((entry) => entry.title)).toContain('15. Aceptación electrónica');
  });

  it('leave the party as blanks and not as gaps of a church', () => {
    expect(segmentsOf(terms().blocks).filter((segment) => segment.kind === 'gap')).toEqual([]);
  });
});

describe('the notice and policy of Alfolí', () => {
  const alfoli = () => publicDocument('ALFOLI', fields);

  it('are one page, titled with the notice', () => {
    expect(alfoli().title).toBe('Aviso de privacidad de Alfolí');
  });

  it('list the notice, the policy and the sections of the policy under it', () => {
    const outline = alfoli().outline;
    expect(outline.slice(0, 3)).toEqual([
      { id: 'aviso', title: 'Aviso de privacidad de Alfolí', level: 2 },
      { id: 'politica', title: 'Política de tratamiento de datos personales de Alfolí', level: 2 },
      { id: expect.any(String), title: expect.stringMatching(/^1\. /), level: 3 },
    ]);
    expect(outline.filter((entry) => entry.level === 3).length).toBeGreaterThan(5);
  });

  it('give every heading of the index its own anchor', () => {
    const ids = anchors(alfoli().blocks);
    expect(new Set(ids).size).toBe(ids.length);
    expect(alfoli().outline.map((entry) => entry.id).sort()).toEqual([...ids].sort());
  });
});

describe('the policy of a church', () => {
  it('is titled with the name of the church and lists its twelve sections', () => {
    const policy = publicDocument('CHURCH_POLICY', fields);
    expect(policy.title).toBe('Política de tratamiento de datos personales de Iglesia Monte de Prueba');
    expect(policy.outline).toHaveLength(12);
  });

  it('carries only the data of the church it was given', () => {
    const text = segmentsOf(publicDocument('CHURCH_POLICY', fields).blocks).map((segment) => segment.text).join(' ');
    expect(text).toContain('Pastor Ejemplo');
    expect(text).toContain('sin NIT');
  });
});
