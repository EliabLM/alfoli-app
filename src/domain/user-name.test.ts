import { describe, expect, it } from 'vitest';
import { planUserName } from './user-name';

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
