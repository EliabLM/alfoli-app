import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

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

const THIRD_PERSON = [
  'guarda y vuelve al buscador',
  'vuelve a salir en el reparto',
  'Usted no acepta nada: los acepta el tesorero',
  'Dos los acepta en nombre',
  'Lo acepta la iglesia',
  'Lo acepta usted',
  'En espera',
];

const SRC = join(process.cwd(), 'src');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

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
