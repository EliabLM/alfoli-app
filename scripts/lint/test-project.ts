import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ESLINT = fileURLToPath(new URL('../../node_modules/eslint/bin/eslint.js', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));
const CHECK_COMMENTS = fileURLToPath(new URL('./check-comments.ts', import.meta.url));
const CHECK_BASELINE = fileURLToPath(new URL('./check-baseline.ts', import.meta.url));
const RULE = new URL('./no-comments.ts', import.meta.url).href;

const CONFIG = `import { noComments, RULE_ID } from '${RULE}';

export default [
  {
    files: ['**/*.{js,mjs}'],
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
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  };

  write('package.json', '{ "type": "module" }');
  write('eslint.config.mjs', CONFIG);
  for (const [path, content] of Object.entries(files)) write(path, content);

  const git = (...args: string[]) => {
    const { passed, output } = run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.hooksPath=/dev/null', ...args]);
    if (!passed) throw new Error(output);
  };
  const commit = () => {
    git('add', '--all');
    git('commit', '--quiet', '--no-gpg-sign', '--message', 'change');
  };
  git('init', '--quiet');
  commit();

  return {
    commit,
    write,
    read: (path: string) => readFileSync(join(cwd, path), 'utf8'),
    remove: (path: string) => rmSync(join(cwd, path)),
    eslint: (...args: string[]) => run(process.execPath, [ESLINT, '.', ...args]),
    script: (path: string, ...args: string[]) => run(process.execPath, [TSX, path, ...args]),
    checkComments: () => run(process.execPath, [TSX, CHECK_COMMENTS]),
    checkBaseline: (...args: string[]) => run(process.execPath, [TSX, CHECK_BASELINE, ...args]),
    destroy: () => rmSync(cwd, { recursive: true, force: true }),
  };
}

export type TestProject = ReturnType<typeof createTestProject>;
