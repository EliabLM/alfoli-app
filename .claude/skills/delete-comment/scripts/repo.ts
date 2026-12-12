import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { ESLint } from 'eslint';

export const git = (...args: string[]) =>
  execFileSync('git', ['--literal-pathspecs', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });

export const isCode = (file: string) => /\.[cm]?[jt]sx?$/.test(file);

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function fail(...problems: string[]): never {
  console.error(problems.join('\n'));
  process.exit(1);
}

export async function codeFiles(zones: string[]) {
  const missing = zones.filter((zone) => !existsSync(zone));
  if (missing.length > 0) fail(...missing.map((zone) => `No existe la zona ${zone}.`));

  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...(zones.length > 0 ? zones : ['.']));
  const files = [...new Set(listed.split('\0'))].filter((file) => isCode(file) && existsSync(file)).sort();
  const eslint = new ESLint();
  const ignored = await Promise.all(files.map((file) => eslint.isPathIgnored(file)));
  return files.filter((_, index) => !ignored[index]);
}
