import { describe, expect, it } from 'vitest';
import {
  MAX_MEMBER_NAME_LENGTH,
  memberInitialsOf,
  planMemberActive,
  planMemberUpdate,
  findSameName,
  planNewMember,
  searchMembers,
  searchTitheMembers,
  type Member,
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

  it('rejects an empty name', () => {
    expect(planNewMember(members, { name: '   ', type: 'PERSON' })).toEqual({
      ok: false,
      errors: ['Falta el nombre del miembro.'],
    });
  });

  it('rejects a name that is too long', () => {
    const result = planNewMember(members, { name: 'a'.repeat(MAX_MEMBER_NAME_LENGTH + 1), type: 'PERSON' });
    expect(result).toEqual({
      ok: false,
      errors: [`El nombre del miembro debe tener como máximo ${MAX_MEMBER_NAME_LENGTH} caracteres.`],
    });
  });

  it('rejects a type that is neither person nor family', () => {
    expect(planNewMember(members, { name: 'Ana', type: 'GROUP' })).toEqual({
      ok: false,
      errors: ['El tipo del miembro debe ser persona o familia.'],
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
