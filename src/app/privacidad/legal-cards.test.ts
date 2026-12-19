import { describe, expect, it } from 'vitest';
import type { LegalBlock, Segment } from '@/domain/legal-texts';
import type { LegalTextsView } from '@/server/legal-texts';
import { legalCardsOf } from './legal-cards';

const view = (publicPages: boolean): LegalTextsView => ({
  churchId: 'c1',
  role: 'TREASURER',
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
  accepted: [],
  pending: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'],
  publicId: 'k7m2x9qa3b',
  publicPages,
});

const alfoli = { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' };

const segmentsOf = (blocks: LegalBlock[]): Segment[] =>
  blocks.flatMap((block) => (block.kind === 'list' ? block.items.flat() : block.segments));

describe('the cards of the texts', () => {
  it('point to the public pages of Alfolí and of the church when they are on', () => {
    const cards = legalCardsOf(view(true), alfoli, 'https://alfoli.example');
    const texts = (type: string) => segmentsOf(cards.find((card) => card.type === type)!.blocks).map((segment) => segment.text);

    expect(texts('CHURCH_NOTICE')).toContain('https://alfoli.example/p/k7m2x9qa3b');
    expect(texts('ALFOLI_NOTICE')).toContain('https://alfoli.example/aviso-de-privacidad');
    expect(texts('TERMS')).toContain('https://alfoli.example/aviso-de-privacidad');
    expect(cards.flatMap((card) => segmentsOf(card.blocks)).filter((segment) => segment.kind === 'gap')).toEqual([]);
  });

  it('keep the gap while the public pages are off, instead of an address that gives 404', () => {
    const cards = legalCardsOf(view(false), alfoli, 'https://alfoli.example');
    const gaps = cards.flatMap((card) => segmentsOf(card.blocks)).filter((segment) => segment.kind === 'gap').map((segment) => segment.text);

    expect(gaps).toContain('[por completar: dónde consultar la política]');
    expect(gaps).toContain('[por completar: enlace a la política de Alfolí]');
    expect(cards.flatMap((card) => segmentsOf(card.blocks)).some((segment) => segment.href)).toBe(false);
  });
});
