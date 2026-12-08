/**
 * The rule of the name of a user (spec #79, stories 14 to 19), the same
 * wherever a name is written. Pure: no database or framework.
 */

import type { Rejection } from './funds';

export type UserNameResult = { ok: true; name: string } | Rejection;

export const MAX_USER_NAME_LENGTH = 80;
const MIN_LETTERS = 2;

/** Controls, formats, line separators and every character that is drawn as nothing. */
const INVISIBLE = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
/** Drawn as an emoji, by default or by its selector: «©» alone is just a symbol. */
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f/u;
/** A letter carries its marks: many scripts cannot be written without them. */
const ONLY_ALLOWED = /^(?:\p{L}\p{M}*|[ '-])*$/u;
const NOT_BETWEEN_LETTERS = /(?<!\p{L}\p{M}*)['-]|['-](?!\p{L})/u;

/** In the order they are checked, after «the name is empty»: the first that fails is the one shown. */
const RULES: readonly [(name: string) => boolean, string][] = [
  [(name) => /\p{N}/u.test(name), 'El nombre no puede llevar números.'],
  [(name) => EMOJI.test(name), 'El nombre no puede llevar emojis.'],
  [
    (name) => !ONLY_ALLOWED.test(name.replace(INVISIBLE, '')),
    'El nombre solo puede llevar letras, espacios, guion y apóstrofo.',
  ],
  [(name) => name.search(INVISIBLE) !== -1, 'El nombre no puede llevar caracteres invisibles.'],
  [(name) => NOT_BETWEEN_LETTERS.test(name), 'El guion y el apóstrofo van entre dos letras.'],
  [(name) => (name.match(/\p{L}/gu)?.length ?? 0) < MIN_LETTERS, 'El nombre debe tener al menos dos letras.'],
  [(name) => [...name].length > MAX_USER_NAME_LENGTH, `El nombre puede tener hasta ${MAX_USER_NAME_LENGTH} caracteres.`],
];

/**
 * Tidies what was typed. Only space separators count as spaces: tabs, line
 * breaks and the zero width space stay, so that the rule can reject them
 * (`trim` and `\s` would silently drop some).
 */
export function normalizeName(typed: string): string {
  return typed
    .normalize('NFC')
    .replace(/’/g, "'")
    .replace(/\p{Zs}+/gu, ' ')
    .replace(/^ | $/g, '');
}

/**
 * The rule of a name, the same for a user and for a member (spec 113, story
 * 16): normalizes, then says which rule failed. `empty` asks for a name that
 * is missing: «su nombre» for a user, «el nombre del miembro» for a member.
 */
export function planName(typed: string, empty: string): UserNameResult {
  const name = normalizeName(typed);
  if (name === '') return { ok: false, errors: [empty] };
  const broken = RULES.find(([fails]) => fails(name));
  return broken ? { ok: false, errors: [broken[1]] } : { ok: true, name };
}

export function planUserName(typed: string): UserNameResult {
  return planName(typed, 'Escriba su nombre.');
}

/** Whether what was typed is the name already saved: then there is nothing to change. */
export function isSameUserName(saved: string, typed: string): boolean {
  return normalizeName(typed) === saved;
}

/** The circle of a name without a single letter: «U», of usuario. */
const NO_INITIALS = 'U';

/**
 * «Ana (tesorera de prueba)» → «AT»: the first letter of the first two words
 * that have one. Names saved before the rule above may carry signs or numbers.
 */
export function initialsOf(name: string): string {
  const initials = name
    .normalize('NFC')
    .split(/\s+/)
    .flatMap((word) => word.match(/\p{L}\p{M}*/u) ?? [])
    .slice(0, 2)
    .join('');
  return initials.toLocaleUpperCase('es') || NO_INITIALS;
}
