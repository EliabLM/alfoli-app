import { describe, expect, it } from 'vitest';
import { findComments, removeComments } from './comments';
import { codeChange } from './same-code';

const before = `'use client';

// uno
import { b } from './b';

/** dos */
type Props = { name: string; /* tres */ size?: number };

export function A({ name, size = 2 }: Props) {
  // @ts-expect-error la prueba manda un tipo inválido
  const c = b(name); // cuatro
  return (
    <p title="// no es un comentario">
      {/* cinco */}
      {c} y {size}
    </p>
  );
}
`;

const FILE = 'src/components/new.tsx';

describe('la comprobación de código idéntico', { timeout: 30_000 }, () => {
  it('pasa si solo se quitaron comentarios', async () => {
    const after = removeComments(FILE, before, await findComments(FILE, before));

    expect(after).not.toMatch(/uno|dos|tres|cuatro|cinco/);
    expect(await codeChange(FILE, before, after)).toBeNull();
  });

  it.each([
    ['un valor', 'size = 2', 'size = 3', 9],
    ['un tipo, que no queda en el JavaScript compilado', 'size?: number', 'size?: string', 7],
    ['una línea de más', 'const c = b(name);', 'const c = b(name);\n  c();', 12],
    ['una línea de menos', "'use client';\n", '', 3],
    ['el texto de una cadena que parece un comentario', '// no es un comentario', '// otro', 13],
    ['el texto de la página', ' y {size}', ' o {size}', null],
    ['una directiva borrada', '  // @ts-expect-error la prueba manda un tipo inválido\n', '', 10],
    ['una directiva en otra línea', "type Props", "// @ts-expect-error\ntype Props", 7],
  ])('falla si cambió %s', async (_, from, to, line) => {
    const after = before.replace(from, to);

    expect(after).not.toBe(before);
    expect(await codeChange(FILE, before, after)).toMatch(line === null ? FILE : `${FILE}:${line} `);
  });

  it('falla si el comentario borrado separaba un return de su valor', async () => {
    const code = 'export function a() {\n  return /* uno\n  */ 1;\n}\n';

    expect(await codeChange('src/lib/new.ts', code, code.replace('/* uno\n  */ ', ''))).toContain('src/lib/new.ts');
  });

  it('falla si al borrar un comentario dos textos de la página se juntan', async () => {
    const code = 'export const A = () => (\n  <p>\n    uno\n    {/* dos */}\n    tres\n  </p>\n);\n';

    expect(await codeChange(FILE, code, code.replace('    {/* dos */}\n', ''))).toContain(FILE);
  });

  it('falla si se borró una directiva escrita dentro de JSX', async () => {
    const directive = '    {/* eslint-disable-next-line no-console */}\n';
    const code = `export const A = () => (\n  <p>\n${directive}    <b />\n  </p>\n);\n`;

    expect(await codeChange(FILE, code, code.replace(directive, ''))).toContain(`${FILE}:3 `);
  });
});
