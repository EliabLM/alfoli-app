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

function pathsOf(zones: string[]) {
  const missing = zones.filter((zone) => !existsSync(zone));
  if (missing.length > 0) fail(...missing.map((zone) => `No existe la zona ${zone}.`));
  return zones.length > 0 ? zones : ['.'];
}

export async function codeFiles(zones: string[]) {
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pathsOf(zones));
  const files = [...new Set(listed.split('\0'))].filter((file) => isCode(file) && existsSync(file)).sort();
  const eslint = new ESLint();
  const ignored = await Promise.all(files.map((file) => eslint.isPathIgnored(file)));
  return files.filter((_, index) => !ignored[index]);
}

export function mergeBase(ref: string) {
  try {
    return execFileSync('git', ['merge-base', ref, 'HEAD'], { encoding: 'utf8', stdio: 'pipe' }).trim();
  } catch {
    return fail(`No hay un commit "${ref}" para comparar.`);
  }
}

export const readAt = (commit: string, file: string) => git('show', `${commit}:${file}`);

export function changedFiles(commit: string, zones: string[]) {
  const scope = ['--', ...pathsOf(zones)];
  const fields = git('diff', '--name-status', '--no-renames', '-z', commit, ...scope).split('\0').filter(Boolean);
  const tracked = fields.flatMap((status, index) => (index % 2 === 0 ? [{ status, file: fields[index + 1] }] : []));
  const untracked = git('ls-files', '-z', '--others', '--exclude-standard', ...scope).split('\0').filter(Boolean);
  return [...tracked, ...untracked.map((file) => ({ status: 'A', file }))];
}
