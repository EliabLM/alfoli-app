import { describe, expect, it } from 'vitest';
import { findComments, removeComments } from './comments';

const texts = async (file: string, code: string) =>
  (await findComments(file, code)).map(({ line, column, start, end }) => `${line}:${column} ${code.slice(start, end)}`);

describe('los comentarios de un archivo', { timeout: 30_000 }, () => {
  it('encuentra los de línea, de bloque y de JSX, con su lugar', async () => {
    const code = [
      '// uno',
      'export const A = () => (',
      '  <p>',
      '    {/* dos',
      '        tres */}',
      "    {'// no es un comentario'}",
      '  </p>',
      '); // cuatro',
      '',
    ].join('\n');

    expect(await texts('src/components/new.tsx', code)).toEqual(['1:1 // uno', '4:6 /* dos\n        tres */', '8:4 // cuatro']);
  });

  it('deja fuera las directivas de herramientas', async () => {
    const code = [
      '/// <reference types="next" />',
      '// @ts-expect-error la prueba manda un tipo inválido',
      'export const a = /* #__PURE__ */ Object.freeze({}); // eslint-disable-line no-console -- un motivo',
      '// uno',
      '',
    ].join('\n');

    expect(await texts('src/lib/new.ts', code)).toEqual(['4:1 // uno']);
  });
});

describe('borrar comentarios', { timeout: 30_000 }, () => {
  const removed = async (code: string[], file = 'src/lib/new.tsx') => {
    const before = code.join('\n');
    return removeComments(file, before, await findComments(file, before)).split('\n');
  };

  it('quita la línea completa, el final de una línea y lo del medio', async () => {
    expect(
      await removed([
        '/** uno */',
        'export const a = 1; // dos',
        '',
        '/*',
        ' * tres',
        ' */',
        'export const b = [1, /* cuatro */ 2];',
        '',
      ]),
    ).toEqual(['export const a = 1;', '', 'export const b = [1, 2];', '']);
  });

  it('quita las llaves de un comentario de JSX', async () => {
    expect(await removed(['export const A = () => (', '  <p>', '    {/* uno */}', '    <b />', '  </p>', ');'])).toEqual([
      'export const A = () => (',
      '  <p>',
      '    <b />',
      '  </p>',
      ');',
    ]);
  });

  it('no deja líneas en blanco de más', async () => {
    expect(
      await removed(['// uno', '', 'const a = 1;', '', '// dos', '', 'export function b() {', '  // tres', '', '  return a;', '', '  // cuatro', '}']),
    ).toEqual(['const a = 1;', '', 'export function b() {', '  return a;', '}']);
  });

  it('conserva las directivas y los comentarios que no se piden', async () => {
    const code = '// uno\n// dos\nexport const a = 1; // eslint-disable-line no-console\n';
    const [first] = await findComments('src/lib/new.ts', code);

    expect(removeComments('src/lib/new.ts', code, [first])).toBe('// dos\nexport const a = 1; // eslint-disable-line no-console\n');
  });
});
