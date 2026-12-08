import { describe, expect, it } from 'vitest';
import { initialsOf, isSameUserName, planUserName } from './user-name';

const accepts = (typed: string, saved = typed) => expect(planUserName(typed)).toEqual({ ok: true, name: saved });

describe('planUserName: normalizes before validating', () => {
  it('trims the ends and turns double spaces into one', () => {
    accepts('  Elena    Ejemplo  ', 'Elena Ejemplo');
  });

  it('treats the non-breaking space of a keyboard or a paste as a space', () => {
    accepts(' Elena  Ejemplo ', 'Elena Ejemplo');
  });

  it('saves the curly apostrophe of a phone keyboard as a straight one', () => {
    accepts('D’Alessandro', "D'Alessandro");
  });

  it('saves a letter typed with a separate accent as one letter', () => {
    accepts('José Nuñez', 'José Nuñez');
  });
});

describe('planUserName: names it accepts', () => {
  it.each([
    'María-José',
    "D'Alessandro",
    'Begoña Muñoz',
    'Zoë Güell',
    'José Ñ',
    'Ли Ван',
    'प्रिया',
    '王芳',
    'Al',
  ])('accepts «%s»', (name) => accepts(name));

  it('accepts 80 characters, counted after normalizing', () => {
    accepts(`  ${'a'.repeat(39)}   ${'b'.repeat(40)}  `, `${'a'.repeat(39)} ${'b'.repeat(40)}`);
  });
});

describe('planUserName: names it rejects, saying which rule failed', () => {
  const rejects = (typed: string, message: string) =>
    expect(planUserName(typed)).toEqual({ ok: false, errors: [message] });

  const EMPTY = 'Escriba su nombre.';
  const NUMBERS = 'El nombre no puede llevar números.';
  const EMOJIS = 'El nombre no puede llevar emojis.';
  const SYMBOLS = 'El nombre solo puede llevar letras, espacios, guion y apóstrofo.';
  const INVISIBLE = 'El nombre no puede llevar caracteres invisibles.';
  const BETWEEN = 'El guion y el apóstrofo van entre dos letras.';
  const TWO_LETTERS = 'El nombre debe tener al menos dos letras.';
  const TOO_LONG = 'El nombre puede tener hasta 80 caracteres.';

  it.each(['', '   ', ' '])('asks for the name when there is none (%j)', (name) => rejects(name, EMPTY));

  it.each(['Elena 2', 'R2D2', 'Juan ½', 'Luis Ⅳ', 'Ana ٣'])('rejects the number in «%s»', (name) =>
    rejects(name, NUMBERS),
  );

  it.each(['Elena 😀', 'Ana ❤️', 'Luis 👨‍👩‍👧', 'Rosa 🇨🇴', 'Marta 👍🏽'])('rejects the emoji in «%s»', (name) =>
    rejects(name, EMOJIS),
  );

  it.each(['ana@ejemplo', 'Ana #', 'Ana $', 'Ana P.', 'ana_perez', 'Ana, Luis', 'Ana ©', 'Ana ‘Anita’', 'Ana–Luisa', '<Ana>'])(
    'rejects the symbol in «%s»',
    (name) => rejects(name, SYMBOLS),
  );

  it.each([
    ['zero width space', 'Ele​na'],
    ['zero width space at the end', 'Elena​'],
    ['byte order mark', '﻿Elena'],
    ['zero width joiner', 'Ele‍na'],
    ['right to left override', 'Elena‮'],
    ['soft hyphen', 'Ele­na'],
    ['tab', 'Elena\tEjemplo'],
    ['line break', 'Elena\n'],
    ['null', 'Ele\u0000na'],
    ['hangul filler, an invisible letter', 'Anaㅤ'],
    ['combining grapheme joiner', 'An͏a'],
  ])('rejects the %s', (_label, name) => rejects(name, INVISIBLE));

  it.each(['-Ana', 'Ana-', "'Ana", "Ana'", 'María--José', "D''Alessandro", 'Ana - Luisa', "D' Alessandro", '--'])(
    'rejects the hyphen or apostrophe that is not between two letters in «%s»',
    (name) => rejects(name, BETWEEN),
  );

  it.each(['A', ' a ', 'é'])('requires two letters (%j)', (name) => rejects(name, TWO_LETTERS));

  it('rejects more than 80 characters', () => rejects('a'.repeat(81), TOO_LONG));

  it('reports one rule at a time, in the order of the table of the Design', () => {
    rejects('7 😀', NUMBERS);
    rejects('😀 @', EMOJIS);
    rejects('@​', SYMBOLS);
    rejects('-​', INVISIBLE);
    rejects('A-', BETWEEN);
    rejects('A'.padEnd(90, '.'), SYMBOLS);
  });
});

describe('initialsOf: the circle of a user (#98)', () => {
  it('takes the first letter of the first two words', () => {
    expect(initialsOf('Lucía Vargas Prueba')).toBe('LV');
  });

  it('ignores signs and numbers', () => {
    expect(initialsOf('Ana (tesorera de prueba)')).toBe('AT');
    expect(initialsOf('2 «Ana» - 3Luisa')).toBe('AL');
  });

  it('keeps the accent and the ñ, also when the accent was typed apart', () => {
    expect(initialsOf('Ñandú Álvarez')).toBe('ÑÁ');
    expect(initialsOf('ñandú a\u0301lvarez')).toBe('ÑÁ');
  });

  it.each(['', '   ', '123', '(-) @ 😀'])('shows «U», of usuario, when there are no letters (%j)', (name) => {
    expect(initialsOf(name)).toBe('U');
  });
});

describe('isSameUserName: whether there is a name to save (#95)', () => {
  it('is the same when only the spaces or the apostrophe of the keyboard differ', () => {
    expect(isSameUserName('Lucía Vargas', 'Lucía Vargas')).toBe(true);
    expect(isSameUserName('Lucía Vargas', '  Lucía   Vargas ')).toBe(true);
    expect(isSameUserName("Ana D'Alessandro", 'Ana D’Alessandro')).toBe(true);
  });

  it('is another when a letter, an accent or a capital changes', () => {
    for (const typed of ['Lucía Vargas Ríos', 'Lucia Vargas', 'lucía vargas', '']) {
      expect(isSameUserName('Lucía Vargas', typed), typed).toBe(false);
    }
  });
});
