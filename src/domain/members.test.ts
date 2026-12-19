import { describe, expect, it } from 'vitest';
import {
  MAX_MEMBER_NAME_LENGTH,
  memberInitialsOf,
  planMemberActive,
  planMemberClaim,
  planMemberUpdate,
  findSameName,
  planNewMember,
  searchMembers,
  searchTitheMembers,
  NO_TITHES,
  titheFiguresByMember,
  type Member,
  type TitheSourceEntry,
} from './members';

const member = (overrides: Partial<Member> & { id: string; name: string }): Member => ({
  type: 'PERSON',
  active: true,
  ...overrides,
});

const galvis = member({ id: 'g', name: 'Galvis Mora', type: 'FAMILY' });
const ruth = member({ id: 'r', name: 'Ruth Galván' });
const angel = member({ id: 'a', name: 'Ángel Pérez' });
const gone = member({ id: 'x', name: 'Gómez Díaz', type: 'FAMILY', active: false });
const members = [galvis, ruth, angel, gone];

describe('planNewMember', () => {
  it('cleans the name and creates an active member of the given type', () => {
    expect(planNewMember(members, { name: '  Ana   Gómez ', type: 'PERSON' })).toEqual({
      ok: true,
      member: { name: 'Ana Gómez', type: 'PERSON', active: true },
    });
  });

  it('asks for the name of the member when there is none, as the Design says', () => {
    expect(planNewMember(members, { name: '   ', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['Escriba el nombre del miembro.'],
    });
  });

  it('rejects a name that is too long', () => {
    const result = planNewMember(members, { name: 'a'.repeat(MAX_MEMBER_NAME_LENGTH + 1), type: 'PERSON' });
    expect(result).toEqual({
      ok: false,
      errors: [`El nombre puede tener hasta ${MAX_MEMBER_NAME_LENGTH} caracteres.`],
    });
  });

  it.each(['GROUP', '', 'company', 'toString'])('rejects «%s», which is not a type of member', (type) => {
    expect(planNewMember(members, { name: 'Ana', type })).toEqual({
      ok: false,
      errors: ['El tipo del miembro debe ser persona, familia o empresa.'],
    });
  });

  it('creates a company', () => {
    expect(planNewMember(members, { name: 'Ferretería El Tornillo', type: 'COMPANY' })).toEqual({
      ok: true,
      member: { name: 'Ferretería El Tornillo', type: 'COMPANY', active: true },
    });
  });

  it('changes a member into a company', () => {
    expect(planMemberUpdate(members, 'r', { name: 'Ruth Galván', type: 'COMPANY' })).toMatchObject({
      ok: true,
      after: { id: 'r', type: 'COMPANY' },
    });
  });

  it('rejects the name of an active member, ignoring capitals, accents and extra spaces', () => {
    for (const name of ['Ruth Galván', 'ruth galvan', '  RUTH   GALVÁN ', 'ángel pérez']) {
      expect(planNewMember(members, { name, type: 'PERSON' })).toEqual({
        ok: false,
        errors: ['Ya hay un miembro con ese nombre.'],
      });
    }
  });

  it('rejects the name of a deactivated member and says to activate it instead', () => {
    expect(planNewMember(members, { name: 'gomez diaz', type: 'FAMILY' })).toEqual({
      ok: false,
      errors: ['Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.'],
    });
  });

  it('allows a name that only looks like another one', () => {
    expect(planNewMember(members, { name: 'Ruth Galván Soto', type: 'PERSON' }).ok).toBe(true);
  });
});

describe('the name of a member follows the rule of the name of a user (spec #113, stories 16 to 18)', () => {
  const rejected = (name: string, message: string) => {
    expect(planNewMember(members, { name, type: 'PERSON' })).toEqual({ ok: false, errors: [message] });
    expect(planMemberUpdate(members, 'r', { name, type: 'PERSON' })).toEqual({ ok: false, errors: [message] });
  };

  it.each([
    ['Ana 2', 'El nombre no puede llevar números.'],
    ['Familia Mora 😀', 'El nombre no puede llevar emojis.'],
    ['Ana @ Mora', 'El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    ['Ana Mora (dos)', 'El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    ['Ana\u200bMora', 'El nombre no puede llevar caracteres invisibles.'],
    ['Ana\tMora', 'El nombre no puede llevar caracteres invisibles.'],
    ['Mora- Ruiz', 'El guion y el apóstrofo van entre dos letras.'],
    ['A', 'El nombre debe tener al menos dos letras.'],
    ['A-', 'El guion y el apóstrofo van entre dos letras.'],
    [`${'a'.repeat(40)} ${'b'.repeat(40)}`, 'El nombre puede tener hasta 80 caracteres.'],
  ])('rejects «%s» at creation and at a rename, saying which rule failed', (name, message) => rejected(name, message));

  it('accepts letters of any language, hyphen and apostrophe between letters, and 80 characters', () => {
    for (const name of ['María-José Núñez', "D'Alessandro Güell", 'Ли Ван', 'Al', `${'a'.repeat(39)} ${'b'.repeat(40)}`]) {
      expect(planNewMember(members, { name, type: 'PERSON' })).toEqual({
        ok: true,
        member: { name, type: 'PERSON', active: true },
      });
    }
  });

  it('trims the ends, turns double spaces into one and saves the curly apostrophe as a straight one', () => {
    expect(planNewMember(members, { name: '  D’Alessandro    Ruiz ', type: 'FAMILY' })).toEqual({
      ok: true,
      member: { name: "D'Alessandro Ruiz", type: 'FAMILY', active: true },
    });
    expect(planMemberUpdate(members, 'r', { name: ' Ruth  Galván   Soto ', type: 'PERSON' })).toMatchObject({
      ok: true,
      after: { name: 'Ruth Galván Soto' },
    });
  });

  it('lets a member whose name predates the rule change its type without renaming it', () => {
    const old = member({ id: 'o', name: 'Ana Gómez (2)' });
    expect(planMemberUpdate([...members, old], 'o', { name: ' Ana Gómez (2) ', type: 'FAMILY' })).toEqual({
      ok: true,
      before: old,
      after: { ...old, type: 'FAMILY' },
    });
  });
});

describe('the name of a member is unique in the church (spec #113, story 19)', () => {
  const diaz = member({ id: 'd', name: 'DIAZ PEREZ', type: 'FAMILY' });

  it('does not create «Díaz Pérez» when «DIAZ PEREZ» exists, active or deactivated', () => {
    for (const existing of [diaz, { ...diaz, active: false }]) {
      expect(planNewMember([existing], { name: 'Díaz Pérez', type: 'FAMILY' }).ok).toBe(false);
    }
  });

  it('does not rename a member to a name that already exists', () => {
    expect(planMemberUpdate([diaz, ruth], 'r', { name: 'díaz  pérez', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['Ya hay un miembro con ese nombre.'],
    });
  });

  it('ignores every accent, not only the Spanish ones', () => {
    const joao = member({ id: 'j', name: 'João Çelik' });
    expect(planNewMember([joao], { name: 'JOAO CELIK', type: 'PERSON' }).ok).toBe(false);
  });

  it('tells apart two families with the same surnames by the rest of the name', () => {
    const lucia = member({ id: 's', name: 'RINCON ORTEGA LUCIA', type: 'FAMILY' });
    expect(planNewMember([lucia], { name: 'RINCON ORTEGA MARTA', type: 'FAMILY' }).ok).toBe(true);
  });
});

describe('findSameName', () => {
  it('finds the member with the same name, active or not', () => {
    expect(findSameName(members, ' GÓMEZ  díaz ')).toBe(gone);
    expect(findSameName(members, 'ruth galvan')).toBe(ruth);
  });

  it('ignores the member being edited, and finds nothing for a new name or an empty one', () => {
    expect(findSameName(members, 'Ruth Galván', 'r')).toBeNull();
    expect(findSameName(members, 'Nadie Nuevo')).toBeNull();
    expect(findSameName(members, '   ')).toBeNull();
  });
});

describe('planMemberUpdate', () => {
  it('changes name and type, returning before and after', () => {
    expect(planMemberUpdate(members, 'r', { name: 'Ruth  Galván Soto', type: 'FAMILY' })).toEqual({
      ok: true,
      before: ruth,
      after: { ...ruth, name: 'Ruth Galván Soto', type: 'FAMILY' },
    });
  });

  it('lets a member keep its own name', () => {
    expect(planMemberUpdate(members, 'r', { name: 'RUTH GALVÁN', type: 'PERSON' }).ok).toBe(true);
  });

  it("rejects another member's name, active or deactivated", () => {
    expect(planMemberUpdate(members, 'r', { name: 'galvis  mora', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['Ya hay un miembro con ese nombre.'],
    });
    expect(planMemberUpdate(members, 'r', { name: 'Gómez Díaz', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.'],
    });
  });

  it('rejects a member that does not exist', () => {
    expect(planMemberUpdate(members, 'zzz', { name: 'Ana', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['El miembro no existe.'],
    });
  });
});

describe('planMemberActive', () => {
  it('deactivates and reactivates, keeping the rest', () => {
    expect(planMemberActive(members, 'r', false)).toEqual({ ok: true, before: ruth, after: { ...ruth, active: false } });
    expect(planMemberActive(members, 'x', true)).toEqual({ ok: true, before: gone, after: { ...gone, active: true } });
  });

  it('rejects a member that does not exist', () => {
    expect(planMemberActive(members, 'zzz', false)).toEqual({ ok: false, errors: ['El miembro no existe.'] });
  });
});

describe('searchMembers', () => {
  const names = (found: Member[]) => found.map((m) => m.name);

  it('finds by part of the name, whatever the capitals', () => {
    expect(names(searchMembers(members, 'GALV'))).toEqual(['Galvis Mora', 'Ruth Galván']);
  });

  it('ignores accents on both sides', () => {
    expect(names(searchMembers(members, 'angel'))).toEqual(['Ángel Pérez']);
    expect(names(searchMembers(members, 'galvan'))).toEqual(['Ruth Galván']);
    expect(names(searchMembers(members, 'perez'))).toEqual(['Ángel Pérez']);
  });

  it('puts names that start with the text before names that only contain it', () => {
    expect(names(searchMembers(members, 'g'))).toEqual(['Galvis Mora', 'Gómez Díaz', 'Ángel Pérez', 'Ruth Galván']);
  });

  it('matches every word typed, in any order', () => {
    expect(names(searchMembers(members, 'galvan ruth'))).toEqual(['Ruth Galván']);
  });

  it('returns everyone, ordered by name, for an empty search', () => {
    expect(names(searchMembers(members, '  '))).toEqual(['Ángel Pérez', 'Galvis Mora', 'Gómez Díaz', 'Ruth Galván']);
  });

  it('leaves out deactivated members when asked, as for a new tithe', () => {
    expect(names(searchMembers(members, 'g', { activeOnly: true }))).toEqual(['Galvis Mora', 'Ángel Pérez', 'Ruth Galván']);
    expect(names(searchMembers(members, 'gomez', { activeOnly: true }))).toEqual([]);
    expect(names(searchMembers(members, 'gomez'))).toEqual(['Gómez Díaz']);
  });

  it('folds the typed text as the unique name rule does, so a curly apostrophe finds a straight one', () => {
    const quoted = member({ id: 'q', name: "Lucía D'Alessandro" });

    expect(names(searchMembers([...members, quoted], 'd’alessandro'))).toEqual(["Lucía D'Alessandro"]);
  });

  it('finds nothing when nothing matches', () => {
    expect(searchMembers(members, 'zzz')).toEqual([]);
  });
});

describe('searchTitheMembers (ALF-29)', () => {
  it('offers only active members and tells apart the deactivated ones that match', () => {
    expect(searchTitheMembers(members, 'gómez')).toEqual({ found: [], deactivated: [gone] });
    expect(searchTitheMembers(members, 'gal')).toEqual({ found: [galvis, ruth], deactivated: [] });
  });

  it('reports no deactivated member for an empty search', () => {
    expect(searchTitheMembers(members, ' ')).toEqual({ found: [angel, galvis, ruth], deactivated: [] });
  });
});

describe('memberInitialsOf: the circle of a member (#102)', () => {
  it('takes only letters from a name with signs or numbers', () => {
    expect(memberInitialsOf('Ana (hija) Prueba')).toBe('AH');
    expect(memberInitialsOf('«Rincón» - 2Ortega')).toBe('RO');
  });

  it('leaves out «Familia» at the start, as the Design does', () => {
    expect(memberInitialsOf('Familia Rincón Ortega')).toBe('RO');
    expect(memberInitialsOf('familia (Rincón) Ortega')).toBe('RO');
  });

  it('keeps the word when it is the whole name', () => {
    expect(memberInitialsOf('Familia')).toBe('F');
  });

  it('shows «U» when there is no letter', () => {
    expect(memberInitialsOf('123 - ()')).toBe('U');
  });
});

describe('the name of a company (issue 336)', () => {
  const company = (name: string) => member({ id: 'f', name, type: 'COMPANY' as Member['type'] });

  it.each([
    'Ferretería El Tornillo S.A.S.',
    'Ferretería El Tornillo 2000',
    'Gómez & Hijos',
    'Repuestos A-1',
    '3M',
  ])('accepts «%s»', (name) => {
    expect(planNewMember(members, { name, type: 'COMPANY' })).toEqual({
      ok: true,
      member: { name, type: 'COMPANY', active: true },
    });
  });

  it.each([
    ['2000', 'El nombre debe tener al menos una letra.'],
    ['20 & 30.', 'El nombre debe tener al menos una letra.'],
    ['Tornillo @ Cía', 'El nombre de una empresa solo puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.'],
    ['Tornillo (centro)', 'El nombre de una empresa solo puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.'],
    ['Tornillo 😀', 'El nombre no puede llevar emojis.'],
    ['Tornillo​Norte', 'El nombre no puede llevar caracteres invisibles.'],
    ['Tornillo -', 'El guion y el apóstrofo van entre dos letras o números.'],
    ['a'.repeat(81), 'El nombre puede tener hasta 80 caracteres.'],
    ['', 'Escriba el nombre del miembro.'],
  ])('rejects «%s», saying which rule failed', (name, message) => {
    expect(planNewMember(members, { name, type: 'COMPANY' })).toEqual({ ok: false, errors: [message] });
  });

  it.each(['PERSON', 'FAMILY'].flatMap((type) => [
    [type, 'Ferretería El Tornillo S.A.S.', 'El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    [type, 'Ferretería El Tornillo 2000', 'El nombre no puede llevar números.'],
    [type, 'Gómez & Hijos', 'El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    [type, '2000', 'El nombre no puede llevar números.'],
  ]))('does not accept for %s the name «%s»', (type, name, message) => {
    expect(planNewMember(members, { name, type })).toEqual({ ok: false, errors: [message] });
  });

  it.each(['ferreteria el tornillo s.a.s.', 'FERRETERÍA  EL TORNILLO S.A.S.'])(
    'is unique ignoring capitals, accents and extra spaces: «%s»',
    (name) => {
      expect(planNewMember([company('Ferretería El Tornillo S.A.S.')], { name, type: 'COMPANY' })).toEqual({
        ok: false,
        errors: ['Ya hay un miembro con ese nombre.'],
      });
    },
  );

  it('is unique across types', () => {
    expect(planNewMember(members, { name: 'galvis mora', type: 'COMPANY' })).toEqual({
      ok: false,
      errors: ['Ya hay un miembro con ese nombre.'],
    });
  });

  const explained =
    'Ese nombre solo vale para una empresa: el de una persona o una familia no lleva números, punto ni «&». Cambie el nombre o deje el tipo en Empresa.';

  it.each(['PERSON', 'FAMILY'].flatMap((type) =>
    ['Ferretería El Tornillo S.A.S.', 'Ferretería El Tornillo 2000', 'Gómez & Hijos'].map((name) => [name, type]),
  ))('does not let «%s» become %s, and explains why', (name, type) => {
    expect(planMemberUpdate([company(name)], 'f', { name, type })).toEqual({ ok: false, errors: [explained] });
  });

  it('explains it too when the name is changed in the same save', () => {
    expect(planMemberUpdate([company('Tornillo')], 'f', { name: 'Tornillo 2000', type: 'PERSON' })).toEqual({
      ok: false,
      errors: [explained],
    });
  });

  it.each(['PERSON', 'FAMILY'])('lets a company become %s when the name fits', (type) => {
    expect(planMemberUpdate([company('Gómez & Hijos')], 'f', { name: 'Gómez', type })).toMatchObject({ ok: true, after: { name: 'Gómez', type } });
    expect(planMemberUpdate([company('Tornillo')], 'f', { name: 'Tornillo', type })).toMatchObject({ ok: true, after: { type } });
  });

  it('gives its own message when the name fits neither rule', () => {
    expect(planMemberUpdate([company('Tornillo')], 'f', { name: 'Tornillo 😀', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['El nombre no puede llevar emojis.'],
    });
  });

  it('lets a person take the name of a company when it becomes one', () => {
    expect(planMemberUpdate(members, 'r', { name: 'Galván & Hijos', type: 'COMPANY' })).toMatchObject({
      ok: true,
      after: { name: 'Galván & Hijos', type: 'COMPANY' },
    });
  });
});

describe('titheFiguresByMember', () => {
  const entry = (overrides: Partial<TitheSourceEntry> & { id: string }): TitheSourceEntry => ({
    type: 'INCOME',
    incomeClass: 'TITHE',
    memberId: 'ana',
    date: '2026-11-15',
    reversesId: null,
    amount: 15_000_000n,
    ...overrides,
  });
  const reversal = (id: string, reversesId: string, memberId = 'ana'): TitheSourceEntry =>
    entry({ id, type: 'REVERSAL', reversesId, memberId, date: '2026-12-20' });

  it('counts the tithes of each member and finds the latest date', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', date: '2026-11-15' }),
      entry({ id: '2', date: '2026-12-06' }),
      entry({ id: '3', memberId: 'caleb', date: '2026-10-04' }),
    ]);

    expect(figures.get('ana')).toEqual({ titheCount: 2, lastTitheOn: '2026-12-06', total: 30_000_000n });
    expect(figures.get('caleb')).toEqual({ titheCount: 1, lastTitheOn: '2026-10-04', total: 15_000_000n });
  });

  it('does not count a reversed tithe, whether or not its reversal is reconciled', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1' }),
      entry({ id: '2', date: '2026-12-06' }),
      reversal('r2', '2'),
    ]);

    expect(figures.get('ana')).toEqual({ titheCount: 1, lastTitheOn: '2026-11-15', total: 15_000_000n });
  });

  it('takes the last tithe that was not reversed, even when an earlier one was reversed after it', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', date: '2026-11-01' }),
      entry({ id: '2', date: '2026-11-22' }),
      entry({ id: '3', date: '2026-12-06' }),
      reversal('r3', '3'),
    ]);

    expect(figures.get('ana')).toEqual({ titheCount: 2, lastTitheOn: '2026-11-22', total: 30_000_000n });
  });

  it('has no tithes left when every one was reversed', () => {
    const figures = titheFiguresByMember([entry({ id: '1' }), reversal('r1', '1')]);

    expect(figures.get('ana') ?? NO_TITHES).toEqual({ titheCount: 0, lastTitheOn: null, total: 0n });
  });

  it('adds the tithes and the offerings of the member, each with its own amount', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', amount: 10_000_000n }),
      entry({ id: '2', incomeClass: 'OFFERING', amount: 2_550_000n, date: '2026-12-06' }),
    ]);

    expect(figures.get('ana')).toEqual({ titheCount: 1, lastTitheOn: '2026-11-15', total: 12_550_000n });
  });

  it('keeps the count and the last tithe to the tithes, so an offering does not change them', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', date: '2026-11-15' }),
      entry({ id: '2', incomeClass: 'OFFERING', date: '2026-12-06' }),
    ]);

    expect(figures.get('ana')).toMatchObject({ titheCount: 1, lastTitheOn: '2026-11-15' });
  });

  it('gives a member who only made offerings a total with no tithes', () => {
    const figures = titheFiguresByMember([entry({ id: '1', incomeClass: 'OFFERING', memberId: 'caleb', amount: 4_000_000n })]);

    expect(figures.get('caleb')).toEqual({ titheCount: 0, lastTitheOn: null, total: 4_000_000n });
  });

  it('does not add a reversed offering, whether or not its reversal is reconciled', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', incomeClass: 'OFFERING', amount: 4_000_000n }),
      entry({ id: '2', incomeClass: 'OFFERING', amount: 1_000_000n }),
      reversal('r2', '2'),
    ]);

    expect(figures.get('ana')).toEqual({ titheCount: 0, lastTitheOn: null, total: 4_000_000n });
  });

  it('has a total of zero when everything the member gave was reversed', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1' }),
      entry({ id: '2', incomeClass: 'OFFERING' }),
      reversal('r1', '1'),
      reversal('r2', '2'),
    ]);

    expect(figures.get('ana') ?? NO_TITHES).toEqual({ titheCount: 0, lastTitheOn: null, total: 0n });
  });

  it('ignores entries without a member and the reversal of an offering', () => {
    const figures = titheFiguresByMember([
      entry({ id: '1', memberId: null }),
      entry({ id: '2', incomeClass: 'OFFERING' }),
      reversal('r2', '2'),
    ]);

    expect(figures.size).toBe(0);
  });
});

describe('planMemberClaim', () => {
  const claimed = member({ id: 'c', name: 'Cruz Ortiz', type: 'FAMILY', claimSince: '2026-12-12' });

  it('marks a member from today', () => {
    expect(planMemberClaim([galvis], 'g', true, '2026-12-20')).toEqual({
      ok: true,
      before: galvis,
      after: { ...galvis, claimSince: '2026-12-20' },
    });
  });

  it('keeps the date a member has been marked since when it is marked again', () => {
    expect(planMemberClaim([claimed], 'c', true, '2026-12-20')).toEqual({ ok: true, before: claimed, after: claimed });
  });

  it('clears the mark', () => {
    expect(planMemberClaim([claimed], 'c', false, '2026-12-20')).toEqual({
      ok: true,
      before: claimed,
      after: { ...claimed, claimSince: null },
    });
  });

  it('leaves a member with no mark as it is when it is cleared', () => {
    const result = planMemberClaim([galvis], 'g', false, '2026-12-20');
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.after.claimSince).toBeFalsy();
  });

  it('refuses a member that does not exist', () => {
    expect(planMemberClaim([galvis], 'zz', true, '2026-12-20')).toEqual({ ok: false, errors: ['El miembro no existe.'] });
  });

  it('keeps the mark when the member is renamed or deactivated', () => {
    const renamed = planMemberUpdate([claimed], 'c', { name: 'Cruz Ortiz Díaz', type: 'FAMILY' });
    expect(renamed.ok && renamed.after.claimSince).toBe('2026-12-12');
    const deactivated = planMemberActive([claimed], 'c', false);
    expect(deactivated.ok && deactivated.after.claimSince).toBe('2026-12-12');
  });
});
