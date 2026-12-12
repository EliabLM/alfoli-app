import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { RULE_ID } from './no-comments';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) });

async function commentLines(filePath: string, code: string) {
  const [{ messages }] = await eslint.lintText(code, { filePath });
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.filter(({ ruleId, severity }) => ruleId === RULE_ID && severity === 2).map(({ line }) => line);
}

describe('el lint del repo', { timeout: 30_000 }, () => {
  it.each([
    'src/domain/new-file.ts',
    'src/domain/new-file.test.ts',
    'src/server/new-file.int.test.ts',
    'e2e/new-file.spec.ts',
    'scripts/new-file.mjs',
    'prisma/new-file.ts',
    'new-file.config.js',
  ])('rechaza un comentario en %s', async (filePath) => {
    expect(await commentLines(filePath, "export const url = 'https://example.com'; // uno\n")).toEqual([1]);
  });

  it('rechaza un comentario de JSX en una página', async () => {
    const code = [
      'export default function Page({ name }: { name: string }) {',
      '  return (',
      '    <p>',
      '      {/* uno */}',
      '      {name} https://example.com',
      '    </p>',
      '  );',
      '}',
    ].join('\n');

    expect(await commentLines('src/app/(app)/new-page/page.tsx', code)).toEqual([4]);
  });

  it('deja fuera el código generado', async () => {
    expect(await commentLines('src/domain/new-file.ts', '// uno\n')).toEqual([1]);
    expect(await eslint.isPathIgnored('src/generated/prisma/client.ts')).toBe(true);
  });
});
