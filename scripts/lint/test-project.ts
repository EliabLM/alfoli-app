import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ESLINT = fileURLToPath(new URL('../../node_modules/eslint/bin/eslint.js', import.meta.url));
const RULE = new URL('./no-comments.ts', import.meta.url).href;

const CONFIG = `import { noComments, RULE_ID } from '${RULE}';

export default [
  {
    files: ['**/*.js'],
    plugins: { alfoli: { rules: { 'no-comments': noComments } } },
    rules: { [RULE_ID]: 'error' },
  },
];
`;

export function createTestProject(files: Record<string, string>) {
  const cwd = mkdtempSync(join(tmpdir(), 'alfoli-lint-'));
  const run = (command: string, args: string[]) => {
    const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: 'utf8' });
    return { passed: status === 0, output: stdout + stderr };
  };
  const write = (path: string, content: string) => writeFileSync(join(cwd, path), content);

  write('package.json', '{ "type": "module" }');
  write('eslint.config.mjs', CONFIG);
  for (const [path, content] of Object.entries(files)) write(path, content);

  return {
    write,
    remove: (path: string) => rmSync(join(cwd, path)),
    eslint: (...args: string[]) => run(process.execPath, [ESLINT, '.', ...args]),
    destroy: () => rmSync(cwd, { recursive: true, force: true }),
  };
}

export type TestProject = ReturnType<typeof createTestProject>;
