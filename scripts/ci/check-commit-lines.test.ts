import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve('scripts/ci/check-commit-lines.ts');

let directory = '';

const baseEnv = (extra: Record<string, string>): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  PATH: process.env.PATH ?? '',
  HOME: directory,
  GIT_CONFIG_NOSYSTEM: '1',
  ...extra,
});

const git = (...args: string[]) => execFileSync('git', args, { cwd: directory, encoding: 'utf8', env: baseEnv({}) }).trim();

function commit(message: string, email = 'dev@example.com') {
  git('-c', 'user.name=Persona', '-c', `user.email=${email}`, 'commit', '--quiet', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'commit-lines-'));
  git('init', '--quiet', '--initial-branch=main');
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function run(env: Record<string, string>) {
  const summary = join(directory, 'summary.md');
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: directory,
    encoding: 'utf8',
    env: baseEnv({ GITHUB_STEP_SUMMARY: summary, ...env }),
  });
  let written = '';
  try {
    written = readFileSync(summary, 'utf8');
  } catch {
    written = '';
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, summary: written };
}

describe('check-commit-lines', () => {
  it('sale con 0 cuando las líneas del PR son cortas, sin mirar las de la base', () => {
    const base = commit('a'.repeat(100));
    const head = commit('fix: algo\n\ncuerpo corto');
    const result = run({ BASE_SHA: base, HEAD_SHA: head });
    expect(result.status).toBe(0);
    expect(result.summary).toContain('Ninguna línea de commit pasa de 72 caracteres.');
  });

  it('sale con 1 y nombra el commit y la línea del cuerpo, sin recortar el mensaje', () => {
    const base = commit('base');
    const long = commit(`fix: algo\n\n${'b'.repeat(73)}`);
    const subject = commit('c'.repeat(300));
    const result = run({ BASE_SHA: base, HEAD_SHA: subject });
    expect(result.status).toBe(1);
    for (const text of [result.stdout, result.summary]) {
      expect(text).toContain(`- ${long.slice(0, 7)}, línea 3, 73 caracteres:`);
      expect(text).toContain(`- ${subject.slice(0, 7)}, línea 1, 300 caracteres:`);
    }
  });

  it('salta los merges y los commits de Dependabot', () => {
    const base = commit('base');
    git('checkout', '--quiet', '-b', 'otra');
    commit('otro cambio');
    git('checkout', '--quiet', 'main');
    commit('a'.repeat(90), '49699333+dependabot[bot]@users.noreply.github.com');
    git('-c', 'user.name=Persona', '-c', 'user.email=dev@example.com', 'merge', '--quiet', '--no-ff', '-m', 'm'.repeat(90), 'otra');
    const result = run({ BASE_SHA: base, HEAD_SHA: git('rev-parse', 'HEAD') });
    expect(result.status).toBe(0);
  });

  it('no revisa lo que ya está en la rama de destino aunque la base llegue atrasada', () => {
    const base = commit('base');
    const main = commit('a'.repeat(90));
    git('update-ref', 'refs/remotes/origin/main', main);
    const head = commit('fix: algo');
    expect(run({ BASE_SHA: base, HEAD_SHA: head, BASE_REF: 'main' }).status).toBe(0);
  });

  it.each([
    ['sin variables', {}],
    ['con algo que no es un SHA', { BASE_SHA: '--output=hecho', HEAD_SHA: 'HEAD' }],
    ['con un SHA que no existe', { BASE_SHA: '0'.repeat(40), HEAD_SHA: '1'.repeat(40) }],
  ])('falla %s en vez de dar el PR por bueno', (_, env: Record<string, string>) => {
    commit('base');
    const result = run(env);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('No se pudieron leer los commits del PR.');
  });
});
