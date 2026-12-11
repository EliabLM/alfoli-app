import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The whole app speaks to the user as "usted" (ALF-31). This guard looks for
 * the "tú" forms most likely to slip into a visible text, so a new screen or
 * error message cannot bring them back.
 */
const TU_FORMS = [
  'tu',
  'tus',
  'tú',
  'tuyo',
  'tuya',
  'tienes',
  'puedes',
  'quieres',
  'debes',
  'eres',
  'estás',
  'sabes',
  'necesitas',
  'elige',
  'espera',
  'acepta',
  'escribe',
  'selecciona',
  'revisa',
  'intenta',
  'vuelve',
  'ingresa',
  'confirma',
  'verifica',
  'corrige',
];
const TU_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}_-])(${TU_FORMS.join('|')})(?![\\p{L}\\p{N}_-])`, 'iu');

/** Phrases where one of those words is the third person, not an order to "tú". */
const THIRD_PERSON = [
  // The keys of the envelopes, from the Design of spec 113: Enter «guarda y vuelve».
  'guarda y vuelve al buscador',
  // The toast of a reactivated fund, from the Design of spec 168: its line item «vuelve a salir».
  'vuelve a salir en el reparto',
];

const SRC = join(process.cwd(), 'src');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Only the lines that can reach the screen: not comments, imports or class names. */
function visibleLines(file: string): { line: number; text: string }[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((text, index) => ({ line: index + 1, text }))
    .filter(({ text }) => {
      const trimmed = text.trim();
      if (/^(\/\/|\*|\/\*|import )/.test(trimmed)) return false;
      return /['"`>]/.test(trimmed);
    })
    .map(({ line, text }) => ({
      line,
      // Drop the class names and the strings that are code, not words.
      text: THIRD_PERSON.reduce(
        (rest, phrase) => rest.replace(phrase, ''),
        text.replace(/className=("[^"]*"|\{[^}]*\})/g, '').replace(/\b(from|import)\s+'[^']*'/g, ''),
      ),
    }));
}

describe('usted', () => {
  it('no visible text of the app uses the "tú" form', () => {
    const found = sources(SRC).flatMap((file) =>
      visibleLines(file)
        .filter(({ text }) => TU_PATTERN.test(text))
        .map(({ line, text }) => `${relative(SRC, file).split(sep).join('/')}:${line}: ${text.trim()}`),
    );
    expect(found).toEqual([]);
  });
});
