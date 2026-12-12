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

describe('los comentarios', () => {
  it('rechaza los de línea y los de bloque, y dice qué hacer con ellos', () => {
    const messages = reported('// uno\nconst a = 1; // dos\n/* tres\n cuatro */\n/** cinco */\nexport { a };\n');

    expect(messages.map((message) => message.line)).toEqual([1, 2, 3, 5]);
    expect(messages[0].message).toMatch(/docs\/adr/);
    expect(messages[0].message).toMatch(/issue/);
  });
});
