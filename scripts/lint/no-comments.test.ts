import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { noComments, RULE_ID } from './no-comments';

function reported(code: string, filename = 'example.ts', allowInlineConfig = true) {
  const messages = new Linter().verify(
    code,
    [
      {
        files: ['**/*.{js,jsx,mjs,ts,tsx}'],
        languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        plugins: { alfoli: { rules: { 'no-comments': noComments } } },
        rules: { [RULE_ID]: 'error' },
      },
    ],
    { filename, allowInlineConfig },
  );
  expect(messages.filter((message) => message.ruleId === null)).toEqual([]);
  return messages.filter((message) => message.ruleId === RULE_ID);
}

const lines = (code: string, filename?: string) => reported(code, filename).map((message) => message.line);

describe('los comentarios', () => {
  it('rechaza los de línea y los de bloque, y dice qué hacer con ellos', () => {
    const messages = reported('// uno\nconst a = 1; // dos\n/* tres\n cuatro */\n/** cinco */\nexport { a };\n');

    expect(messages.map((message) => message.line)).toEqual([1, 2, 3, 5]);
    expect(messages[0].message).toMatch(/docs\/adr/);
    expect(messages[0].message).toMatch(/issue/);
  });

  it('rechaza los de JSX', () => {
    const code = 'export const A = () => (\n  <p>\n    {/* uno */}\n    <b /* dos */ />\n  </p>\n);\n';

    expect(lines(code, 'example.jsx')).toEqual([3, 4]);
  });

  it('no confunde con un comentario el texto de una cadena, una URL, una plantilla, una expresión regular o JSX', () => {
    const code = [
      "const url = 'https://example.com/a';",
      "const text = '/* no es un comentario */';",
      'const template = `// tampoco ${url} /* ni esto */`;',
      'const pattern = /\\/\\/.*/;',
      'const view = <a href="https://example.com">https://example.com {text}</a>;',
      'export { template, pattern, view }; // este sí',
    ].join('\n');

    expect(lines(code, 'example.jsx')).toEqual([6]);
  });
});

describe('las directivas de herramientas', () => {
  it.each([
    ['eslint-disable de una regla', '/* eslint-disable no-console */'],
    ['eslint-disable de varias reglas', '/* eslint-disable no-console, react-hooks/exhaustive-deps */'],
    ['eslint-disable-next-line', '// eslint-disable-next-line @typescript-eslint/no-explicit-any'],
    ['eslint-disable-line con su motivo', '// eslint-disable-line no-restricted-syntax -- el código del sobre tiene 4 cifras'],
    ['@ts-expect-error con su motivo', '// @ts-expect-error la prueba manda un tipo inválido'],
    ['@ts-expect-error en un bloque', '/* @ts-expect-error tipo inválido */'],
    ['/// <reference>', '/// <reference types="next" />'],
    ['#__PURE__', 'export const a = /* #__PURE__ */ Object.freeze({});'],
    ['la primera línea #!', '#!/usr/bin/env node'],
    ['@type en un archivo JavaScript', '/** @type {import("next").NextConfig} */', 'next.config.mjs'],
  ])('deja pasar %s', (_, code, filename?: string) => {
    expect(lines(`${code}\n`, filename)).toEqual([]);
  });

  it.each([
    ['una directiva que la lista no permite', '// @ts-ignore'],
    ['texto antes de la directiva', '// aquí sobra un @ts-expect-error'],
    ['texto después de #__PURE__', '/* #__PURE__ porque sí */'],
    ['eslint-disable con una explicación en lugar de la regla', '/* eslint-disable porque la lista no cambia */'],
    ['eslint-disable en un comentario de línea, que ESLint no lee', '// eslint-disable no-console'],
    ['@type en un archivo TypeScript', '/** @type {string} */'],
    ['@type con una explicación', '/** @type {string} el nombre */', 'next.config.mjs'],
  ])('rechaza %s', (_, code, filename?: string) => {
    expect(lines(`${code}\n`, filename)).toEqual([1]);
  });
});

describe('los intentos de apagar la regla', () => {
  it.each([
    ['eslint-disable sin nombre de regla', '/* eslint-disable */'],
    ['eslint-disable sin regla, solo con su motivo', '/* eslint-disable -- es temporal */'],
    ['eslint-disable-next-line sin nombre de regla', '// eslint-disable-next-line'],
    ['eslint-disable-line sin nombre de regla', 'const a = 1; // eslint-disable-line'],
    ['eslint-disable de esta regla', '/* eslint-disable alfoli/no-comments */'],
    ['eslint-disable de esta regla junto a otra', '// eslint-disable-next-line no-console, "alfoli/no-comments"'],
    ['esta regla apagada en un comentario de configuración', '/* eslint alfoli/no-comments: "off" */'],
  ])('distingue %s de un comentario cualquiera', (_, code) => {
    const messages = reported(`${code}\n`, 'example.ts', false);

    expect(messages).toMatchObject([{ line: 1, messageId: 'bypass' }]);
    expect(messages[0].message).toContain('alfoli/no-comments');
  });
});
