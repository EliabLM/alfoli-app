import { describe, expect, it } from 'vitest';
import {
  acceptedTextLines,
  acceptanceKey,
  acceptanceLabel,
  legalSeenToken,
  legalTextCards,
  LEGAL_TEXT_TYPES,
  LEGAL_TEXT_VERSIONS,
  missingChurchData,
  mustVisitLegalTexts,
  pendingLegalTexts,
  planLegalAcceptance,
  renderLegalText,
  type AcceptedText,
  type AlfoliContact,
  type ChurchLegalData,
  type LegalBlock,
  type LegalFields,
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

const fields: LegalFields = { church, alfoli };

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

const accepted = (type: AcceptedText['type'], version: string | null): AcceptedText => ({ type, version });

const allAccepted = LEGAL_TEXT_TYPES.map((type) => accepted(type, LEGAL_TEXT_VERSIONS[type]));

describe('the three texts', () => {
  it('each one has its own version', () => {
    expect(LEGAL_TEXT_TYPES).toEqual(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']);
    expect(LEGAL_TEXT_VERSIONS).toEqual({ TERMS: '1', ALFOLI_NOTICE: '1', CHURCH_NOTICE: '2' });
  });

  it('has a card per text, with the church name in the church notice', () => {
    const cards = legalTextCards('Iglesia Monte de Prueba');
    expect(cards.map((card) => card.type)).toEqual(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']);
    expect(cards.map((card) => card.title)).toEqual([
      'Términos de servicio y contrato de transmisión',
      'Aviso de privacidad de Alfolí',
      'Aviso de privacidad de Iglesia Monte de Prueba',
    ]);
    expect(cards.map((card) => card.acceptedBy)).toEqual(['church', 'user', 'church']);
  });

  it('carries the text of the spec as it was written, without a provisional mark', () => {
    const terms = plain(renderLegalText('TERMS', fields));
    expect(terms).toContain('Términos de servicio de Alfolí y contrato de transmisión de datos');
    expect(terms).toContain('Quien acepta declara que es tesorero de la iglesia y que actúa en nombre y con permiso de su representante legal');
    expect(terms).toContain('Cloudflare R2: copia semanal cifrada. Jurisdicción: Unión Europea.');
    expect(plain(renderLegalText('ALFOLI_NOTICE', fields))).toContain('Los nombres, diezmos y ofrendas de los miembros de cada iglesia son responsabilidad de esa iglesia');
    expect(plain(renderLegalText('CHURCH_NOTICE', fields))).toContain('Son datos sensibles y darlos es voluntario.');
    for (const type of LEGAL_TEXT_TYPES) {
      expect(plain(renderLegalText(type, fields))).not.toMatch(/provisional/i);
      expect(plain(renderLegalText(type, fields))).toContain(`Versión ${LEGAL_TEXT_VERSIONS[type]},`);
    }
  });

  it('keeps the structure: headings, lists and bold', () => {
    const blocks = renderLegalText('TERMS', fields);
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(blocks.some((block) => block.kind === 'list' && block.ordered)).toBe(true);
    expect(blocks.some((block) => block.kind === 'list' && !block.ordered)).toBe(true);
    expect(segmentsOf(blocks).some((segment) => segment.bold && segment.text === 'Responsable:')).toBe(true);
  });
});

describe('filling the church notice', () => {
  const notice = () => renderLegalText('CHURCH_NOTICE', fields);

  it('says the device keeps a copy of the data of the church, with member names and amounts, and the Sin enviar', () => {
    const text = plain(notice());
    expect(text).toContain('Copia en el dispositivo.');
    expect(text).toContain('modo sin conexión');
    expect(text).toContain('en el dispositivo de quien lo use, tesorero o pastor, una copia');
    expect(text).toContain('una copia de los datos de la iglesia, incluidos los nombres de los miembros y los montos');
    expect(text).toContain('lo que está Sin enviar');
    expect(text).toContain('Se borran al cerrar sesión.');
  });

  it('does not put the copy on the device in the other two texts', () => {
    expect(plain(renderLegalText('TERMS', fields))).not.toContain('Copia en el dispositivo.');
    expect(plain(renderLegalText('ALFOLI_NOTICE', fields))).not.toContain('Copia en el dispositivo.');
  });

  it('puts the church data where the template has fields, marked as the church data', () => {
    const text = plain(notice());
    expect(text).toContain('Aviso de privacidad de Iglesia Monte de Prueba');
    expect(text).toContain('Iglesia Monte de Prueba, NIT 900.000.000-1, de Ciudad de Prueba, representada por Pastor Ejemplo');
    expect(text).toContain('Contacto: iglesia@ejemplo.test, 300 000 0000, Calle 1 # 2-3.');
    expect(text).toContain('Los atiende el tesorero en consultas@ejemplo.test.');
    expect(segmentsOf(notice()).filter((segment) => segment.kind === 'church').map((segment) => segment.text)).toContain('Pastor Ejemplo');
  });

  it('says the church has no NIT instead of leaving a hole', () => {
    const text = plain(renderLegalText('CHURCH_NOTICE', { church: { ...church, nit: null }, alfoli }));
    expect(text).toContain('Iglesia Monte de Prueba, sin NIT, de Ciudad de Prueba');
    expect(text).not.toContain('[NIT');
  });

  it('uses the church email and phone when it left no contact for queries', () => {
    const text = plain(renderLegalText('CHURCH_NOTICE', { church: { ...church, contact: null }, alfoli }));
    expect(text).toContain('Los atiende el tesorero en iglesia@ejemplo.test, 300 000 0000.');
  });

  it('shows a clear gap for a required datum the church has not filled in', () => {
    const blocks = renderLegalText('CHURCH_NOTICE', { church: { ...church, representative: null, phone: null }, alfoli });
    const gaps = segmentsOf(blocks).filter((segment) => segment.kind === 'gap').map((segment) => segment.text);
    expect(gaps).toContain('[por completar: representante legal o pastor responsable]');
    expect(gaps).toContain('[por completar: teléfono de la iglesia]');
  });

  it('shows a gap where the public policy page is still not there', () => {
    const gaps = segmentsOf(notice()).filter((segment) => segment.kind === 'gap').map((segment) => segment.text);
    expect(gaps).toEqual(['[por completar: dónde consultar la política]']);
  });
});

describe('filling the texts with the contact of Alfolí', () => {
  it('uses the contact of Alfolí in the terms and in its notice', () => {
    const terms = plain(renderLegalText('TERMS', fields));
    expect(terms).toContain('alfoli@ejemplo.test, 601 000 0000, Carrera 9 # 8-7');
    expect(terms).toContain('avisando a alfoli@ejemplo.test');
    const notice = plain(renderLegalText('ALFOLI_NOTICE', fields));
    expect(notice).toContain('Contacto: alfoli@ejemplo.test, 601 000 0000, Carrera 9 # 8-7.');
    expect(segmentsOf(renderLegalText('ALFOLI_NOTICE', fields)).filter((segment) => segment.kind === 'alfoli')).not.toHaveLength(0);
  });

  it('shows clear gaps when the server has no contact of Alfolí', () => {
    const blocks = renderLegalText('ALFOLI_NOTICE', { church, alfoli: { address: null, city: null, phone: null, email: null } });
    const gaps = segmentsOf(blocks).filter((segment) => segment.kind === 'gap').map((segment) => segment.text);
    expect(gaps).toContain('[por completar: correo de Alfolí]');
    expect(gaps).toContain('[por completar: teléfono de Alfolí]');
    expect(gaps).toContain('[por completar: dirección de Alfolí]');
  });

  it('leaves no square-bracket field of the template unfilled', () => {
    for (const type of LEGAL_TEXT_TYPES) {
      const brackets = segmentsOf(renderLegalText(type, fields)).filter((segment) => /\[[A-ZÁÉÍÓÚ ,]+/.test(segment.text) && segment.kind !== 'gap');
      expect(brackets).toEqual([]);
    }
  });
});

describe('acceptanceLabel', () => {
  const label = (type: Parameters<typeof acceptanceLabel>[0]) => acceptanceLabel(type, church).map((segment) => segment.text).join('');

  it('says who the treasurer acts for in the terms', () => {
    expect(label('TERMS')).toBe(
      'Soy tesorero de Iglesia Monte de Prueba y actúo en nombre de Pastor Ejemplo. Acepto, en nombre de la iglesia, los términos de servicio y el contrato de transmisión de datos de Alfolí, versión 1.',
    );
  });

  it('has the exact text of the spec for the other two', () => {
    expect(label('ALFOLI_NOTICE')).toBe('Leí este aviso y autorizo el tratamiento de mis datos según la política de Alfolí.');
    expect(label('CHURCH_NOTICE')).toBe(
      'Acepto este aviso y la política de tratamiento de datos en nombre de Iglesia Monte de Prueba. Alfolí guarda esta versión mientras la iglesia la use.',
    );
  });
});

describe('pendingLegalTexts', () => {
  it('asks the treasurer for the three when nothing is accepted', () => {
    expect(pendingLegalTexts('TREASURER', [])).toEqual(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']);
  });

  it('does not count what was accepted of the provisional notice', () => {
    expect(pendingLegalTexts('TREASURER', [accepted(null, null)])).toHaveLength(3);
  });

  it('asks nothing when the three current versions are accepted', () => {
    expect(pendingLegalTexts('TREASURER', allAccepted)).toEqual([]);
  });

  it('asks only the text whose version changed', () => {
    const old = allAccepted.map((text) => (text.type === 'ALFOLI_NOTICE' ? accepted('ALFOLI_NOTICE', '0') : text));
    expect(pendingLegalTexts('TREASURER', old)).toEqual(['ALFOLI_NOTICE']);
  });

  it('asks only the church notice of whoever accepted the first version of the three', () => {
    const first = LEGAL_TEXT_TYPES.map((type) => accepted(type, '1'));
    expect(pendingLegalTexts('TREASURER', first)).toEqual(['CHURCH_NOTICE']);
  });

  it('asks the pastor for nothing: the pastor only reads', () => {
    expect(pendingLegalTexts('PASTOR', [])).toEqual([]);
  });
});

describe('planLegalAcceptance', () => {
  const plan = (pending: Parameters<typeof planLegalAcceptance>[0]['pending'], marked: Parameters<typeof planLegalAcceptance>[0]['marked']) =>
    planLegalAcceptance({ pending, marked, churchName: 'Iglesia Monte de Prueba' });

  it('accepts when every pending text is marked, and the terms carry the representation', () => {
    expect(plan(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'], ['CHURCH_NOTICE', 'TERMS', 'ALFOLI_NOTICE'])).toEqual({
      ok: true,
      types: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'],
      representsChurch: true,
    });
  });

  it('does not take a representation when the terms are not pending', () => {
    expect(plan(['ALFOLI_NOTICE'], ['ALFOLI_NOTICE'])).toEqual({ ok: true, types: ['ALFOLI_NOTICE'], representsChurch: false });
  });

  it('ignores what is marked but not pending', () => {
    expect(plan(['ALFOLI_NOTICE'], ['TERMS', 'ALFOLI_NOTICE'])).toMatchObject({ ok: true, types: ['ALFOLI_NOTICE'] });
  });

  it('says what is missing, by the name of the text', () => {
    expect(plan(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'], ['TERMS'])).toEqual({
      ok: false,
      errors: ['Falta marcar: Aviso de privacidad de Alfolí; Aviso de privacidad de la iglesia.'],
    });
    expect(plan(['TERMS'], [])).toEqual({ ok: false, errors: ['Falta marcar: Términos de servicio y contrato de transmisión.'] });
  });

  it('has nothing to accept when nothing is pending', () => {
    expect(plan([], [])).toEqual({ ok: true, types: [], representsChurch: false });
  });
});

describe('acceptanceKey', () => {
  it('is different for each text, so two texts of the same version are two records', () => {
    expect(acceptanceKey('TERMS', '1')).not.toBe(acceptanceKey('ALFOLI_NOTICE', '1'));
    expect(acceptanceKey('TERMS', '1')).toBe('TERMS:1');
  });
});

describe('missingChurchData', () => {
  it('lists what the church notice needs and the church has not filled in', () => {
    expect(missingChurchData(church)).toEqual([]);
    expect(missingChurchData({ ...church, city: null, representative: null, email: null })).toEqual([
      'la ciudad',
      'el correo',
      'el representante legal o pastor responsable',
    ]);
  });
});

describe('mustVisitLegalTexts', () => {
  const userId = 'user-1';

  it('sends the treasurer while something is pending', () => {
    expect(mustVisitLegalTexts({ role: 'TREASURER', accepted: [], seenToken: null, userId })).toBe(true);
    expect(mustVisitLegalTexts({ role: 'TREASURER', accepted: allAccepted, seenToken: null, userId })).toBe(false);
  });

  it('sends the pastor once, until they read the current versions', () => {
    expect(mustVisitLegalTexts({ role: 'PASTOR', accepted: [], seenToken: null, userId })).toBe(true);
    expect(mustVisitLegalTexts({ role: 'PASTOR', accepted: [], seenToken: legalSeenToken(userId), userId })).toBe(false);
    expect(mustVisitLegalTexts({ role: 'PASTOR', accepted: [], seenToken: legalSeenToken('user-2'), userId })).toBe(true);
  });

  it('the token of the pastor changes with the versions', () => {
    expect(legalSeenToken(userId)).toContain(userId);
    expect(legalSeenToken(userId)).toContain('TERMS:1');
  });
});

describe('acceptedTextLines', () => {
  const at = (iso: string) => new Date(iso);

  it('lists the three texts with the version and the day the treasurer accepted them', () => {
    const lines = acceptedTextLines(
      [
        { type: 'CHURCH_NOTICE', version: '2', acceptedAt: at('2026-12-18T15:00:00-05:00') },
        { type: 'TERMS', version: '1', acceptedAt: at('2026-12-18T15:00:00-05:00') },
        { type: 'ALFOLI_NOTICE', version: '1', acceptedAt: at('2026-12-18T15:00:00-05:00') },
      ],
      'Casa de Oración Ejemplo',
    );

    expect(lines.map((line) => line.type)).toEqual(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']);
    expect(lines.map((line) => line.title)).toEqual([
      'Términos de servicio y contrato de transmisión',
      'Aviso de privacidad de Alfolí',
      'Aviso de privacidad de Casa de Oración Ejemplo',
    ]);
    expect(lines.map((line) => line.version)).toEqual(['1', '1', '2']);
    expect(lines.every((line) => line.acceptedOn === '18 de diciembre de 2026')).toBe(true);
    expect(lines.every((line) => line.readable)).toBe(true);
  });

  it('counts the day in Bogotá, not in UTC', () => {
    const [line] = acceptedTextLines([{ type: 'TERMS', version: '1', acceptedAt: at('2026-12-19T02:30:00Z') }], 'Casa');

    expect(line.acceptedOn).toBe('18 de diciembre de 2026');
  });

  it('keeps the latest acceptance of a text and marks as unreadable a version the repo no longer holds', () => {
    const lines = acceptedTextLines(
      [
        { type: 'TERMS', version: '0', acceptedAt: at('2026-11-01T12:00:00-05:00') },
        { type: 'TERMS', version: '0', acceptedAt: at('2026-10-01T12:00:00-05:00') },
      ],
      'Casa',
    );

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ version: '0', currentVersion: '1', readable: false, acceptedOn: '1 de noviembre de 2026' });
  });

  it('skips the old acceptances that carry no text and says nothing of texts never accepted', () => {
    const lines = acceptedTextLines(
      [
        { type: null, version: null, acceptedAt: at('2026-12-01T12:00:00-05:00') },
        { type: 'ALFOLI_NOTICE', version: '1', acceptedAt: at('2026-12-18T12:00:00-05:00') },
      ],
      'Casa',
    );

    expect(lines.map((line) => line.type)).toEqual(['ALFOLI_NOTICE']);
  });
});
