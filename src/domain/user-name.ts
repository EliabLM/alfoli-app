import type { Rejection } from './funds';

export type UserNameResult = { ok: true; name: string } | Rejection;

export const MAX_USER_NAME_LENGTH = 80;
const MIN_LETTERS = 2;

const INVISIBLE = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f/u;
const ONLY_ALLOWED = /^(?:\p{L}\p{M}*|[ '-])*$/u;
const NOT_BETWEEN_LETTERS = /(?<!\p{L}\p{M}*)['-]|['-](?!\p{L})/u;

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

const COMPANY_ALLOWED = /^(?:\p{L}\p{M}*|\p{Nd}|[ '.&-])*$/u;
const NOT_BETWEEN_LETTERS_OR_DIGITS = /(?<!\p{L}\p{M}*|\p{Nd})['-]|['-](?![\p{L}\p{Nd}])/u;

const COMPANY_RULES: typeof RULES = [
  [(name) => EMOJI.test(name), 'El nombre no puede llevar emojis.'],
  [
    (name) => !COMPANY_ALLOWED.test(name.replace(INVISIBLE, '')),
    'El nombre de una empresa solo puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.',
  ],
  [(name) => name.search(INVISIBLE) !== -1, 'El nombre no puede llevar caracteres invisibles.'],
  [(name) => NOT_BETWEEN_LETTERS_OR_DIGITS.test(name), 'El guion y el apóstrofo van entre dos letras o números.'],
  [(name) => !/\p{L}/u.test(name), 'El nombre debe tener al menos una letra.'],
  [(name) => [...name].length > MAX_USER_NAME_LENGTH, `El nombre puede tener hasta ${MAX_USER_NAME_LENGTH} caracteres.`],
];

export function normalizeName(typed: string): string {
  return typed
    .normalize('NFC')
    .replace(/’/g, "'")
    .replace(/\p{Zs}+/gu, ' ')
    .replace(/^ | $/g, '');
}

function planWith(rules: typeof RULES, typed: string, empty: string): UserNameResult {
  const name = normalizeName(typed);
  if (name === '') return { ok: false, errors: [empty] };
  const broken = rules.find(([fails]) => fails(name));
  return broken ? { ok: false, errors: [broken[1]] } : { ok: true, name };
}

export function planName(typed: string, empty: string): UserNameResult {
  return planWith(RULES, typed, empty);
}

export function planCompanyName(typed: string, empty: string): UserNameResult {
  return planWith(COMPANY_RULES, typed, empty);
}

export function planUserName(typed: string): UserNameResult {
  return planName(typed, 'Escriba su nombre.');
}

export function isSameUserName(saved: string, typed: string): boolean {
  return normalizeName(typed) === saved;
}

const NO_INITIALS = 'U';

export function initialsOf(name: string): string {
  const initials = name
    .normalize('NFC')
    .split(/\s+/)
    .flatMap((word) => word.match(/\p{L}\p{M}*/u) ?? [])
    .slice(0, 2)
    .join('');
  return initials.toLocaleUpperCase('es') || NO_INITIALS;
}
