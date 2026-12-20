import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = 'scripts/ci/check-pr-evidence.ts';
const COMPLETE = [
  '## Cómo se probó',
  '',
  'Pruebas en verde.',
  '',
  '## RED → GREEN',
  '',
  '4 fallan, luego 4 de 4.',
  '',
  '## Evidencia',
  '',
  'Sin cambio visible: es una regla pura.',
].join('\n');

let directory = '';

const baseEnv = (extra: Record<string, string>): NodeJS.ProcessEnv => ({ NODE_ENV: 'test', PATH: process.env.PATH ?? '', ...extra });

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'pr-evidence-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function run(env: Record<string, string>) {
  const summary = join(directory, 'summary.md');
  const result = spawnSync(process.execPath, [SCRIPT], {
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

describe('check-pr-evidence', () => {
  it('sale con 0 y resume cuando el cuerpo está completo', () => {
    const result = run({ PR_TITLE: 'feat(libro): algo', PR_BODY: COMPLETE, PR_AUTHOR: 'EliabLM' });
    expect(result.status).toBe(0);
    expect(result.summary).toContain('La evidencia del PR está completa');
  });

  it('sale con 1 y lista lo que falta en la salida y en el resumen del job', () => {
    const result = run({ PR_TITLE: 'fix: algo', PR_BODY: '## Resumen\n\nnada', PR_AUTHOR: 'EliabLM' });
    expect(result.status).toBe(1);
    for (const text of [result.stdout, result.summary]) {
      expect(text).toContain('Falta la sección «Cómo se probó».');
      expect(text).toContain('Falta la sección «RED → GREEN»');
      expect(text).toContain('Falta la sección «Evidencia»');
    }
  });

  it('deja pasar a Dependabot sin cuerpo', () => {
    const result = run({ PR_TITLE: 'build(deps): bump next', PR_BODY: '', PR_AUTHOR: 'dependabot[bot]' });
    expect(result.status).toBe(0);
    expect(result.summary).toContain('Dependabot');
  });

  it('sin variables falla por el título en vez de romperse', () => {
    const result = run({});
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('Conventional Commits');
  });

  it('un título con comandos de shell es solo texto', () => {
    const result = run({ PR_TITLE: 'chore: $(touch hecho) `touch hecho`', PR_BODY: '## Cómo se probó\n\nx', PR_AUTHOR: 'EliabLM' });
    expect(result.status).toBe(0);
    expect(() => readFileSync(join(process.cwd(), 'hecho'))).toThrow();
  });

  it('sin GITHUB_STEP_SUMMARY igual imprime el informe', () => {
    const result = spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      env: baseEnv({ PR_TITLE: 'docs: x', PR_BODY: '', PR_AUTHOR: 'EliabLM' }),
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('Falta la sección «Cómo se probó».');
  });
});
