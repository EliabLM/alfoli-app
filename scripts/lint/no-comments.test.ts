import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { noComments, RULE_ID } from './no-comments';

function reported(code: string, filename = 'example.ts') {
  const messages = new Linter().verify(
    code,
    [
      {
        files: ['**/*.{js,jsx,ts,tsx}'],
        languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: { alfoli: { rules: { 'no-comments': noComments } } },
        rules: { [RULE_ID]: 'error' },
      },
    ],
    { filename },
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
