import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestRepo, type TestRepo } from './test-repo';

const A = '// uno\nexport const a = 1; // dos\n';
const B = '// tres\nexport const b = 1;\n';

describe('borrar los comentarios clasificados', { timeout: 60_000 }, () => {
  let repo: TestRepo;

  const classify = (...rows: string[][]) => repo.write('clasificacion.tsv', rows.map((row) => row.join('\t')).join('\n') + '\n');
  const untouched = () => {
    expect(repo.read('src/lib/a.ts')).toBe(A);
    expect(repo.read('src/lib/b.ts')).toBe(B);
  };

  beforeEach(() => {
    repo = createTestRepo({ 'src/lib/a.ts': A, 'src/lib/b.ts': B, 'src/app/c.ts': '// cuatro\n', 'docs/adr/0001-uno.md': '# Uno\n' });
  });

  afterEach(() => repo.destroy());

  it('borra los de la zona cuando todos tienen categoría', () => {
    classify(
      ['src/lib/a.ts:1:1', 'Decision Record', 'docs/adr/0001-uno.md'],
      ['src/lib/a.ts:2:21', 'Excuse', '#12'],
      ['src/lib/b.ts:1:1', 'Tautology'],
    );

    expect(repo.delete('clasificacion.tsv', 'src/lib')).toMatchObject({ passed: true, output: expect.stringContaining('3 comentarios') });

    expect(repo.read('src/lib/a.ts')).toBe('export const a = 1;\n');
    expect(repo.read('src/lib/b.ts')).toBe('export const b = 1;\n');
    expect(repo.read('src/app/c.ts')).toBe('// cuatro\n');
  });

  it('deja el que espera a su issue', () => {
    classify(['src/lib/a.ts:1:1', 'Stale'], ['src/lib/a.ts:2:21', 'Excuse', '#12', '#12'], ['src/lib/b.ts:1:1', 'Tautology']);

    expect(repo.delete('clasificacion.tsv', 'src/lib')).toMatchObject({ passed: true, output: expect.stringContaining('2 comentarios') });

    expect(repo.read('src/lib/a.ts')).toBe('export const a = 1; // dos\n');
  });

  it('no borra nada si falta clasificar un comentario o sobra uno', () => {
    classify(['src/lib/a.ts:1:1', 'Stale'], ['src/lib/a.ts:9:1', 'Stale'], ['src/lib/b.ts:1:1', 'Tautology']);

    const { passed, output } = repo.delete('clasificacion.tsv', 'src/lib');

    expect(passed).toBe(false);
    expect(output).toContain('src/lib/a.ts:2:21');
    expect(output).toContain('src/lib/a.ts:9:1');
    untouched();
  });

  it.each([
    ['una categoría que no existe', ['Obvio']],
    ['una excusa sin issue', ['Excuse']],
    ['una decisión sin ADR', ['Decision Record', '#12']],
    ['una decisión con un ADR que no existe', ['Decision Record', 'docs/adr/0009-no.md']],
    ['uno que se queda sin decir qué issue lo resuelve', ['Stale', '', 'después']],
  ])('no borra nada con %s', (_, row) => {
    classify(['src/lib/a.ts:1:1', ...row], ['src/lib/a.ts:2:21', 'Stale'], ['src/lib/b.ts:1:1', 'Tautology']);

    expect(repo.delete('clasificacion.tsv', 'src/lib')).toMatchObject({ passed: false, output: expect.stringContaining('src/lib/a.ts:1:1') });
    untouched();
  });

  it('no borra nada si un comentario está clasificado dos veces', () => {
    classify(['src/lib/b.ts:1:1', 'Stale'], ['src/lib/b.ts:1:1', 'Excuse', '#12']);

    expect(repo.delete('clasificacion.tsv', 'src/lib/b.ts')).toMatchObject({ passed: false, output: expect.stringContaining('src/lib/b.ts:1:1') });
    untouched();
  });

  it('no borra nada si quitar un comentario cambia el código, y dice cuál', () => {
    repo.write('src/lib/c.tsx', '// uno\nexport const C = () => (\n  <p>\n    a\n    {/* dos */}\n    b\n  </p>\n);\n');
    classify(
      ['src/lib/a.ts:1:1', 'Stale'],
      ['src/lib/a.ts:2:21', 'Stale'],
      ['src/lib/b.ts:1:1', 'Stale'],
      ['src/lib/c.tsx:1:1', 'Stale'],
      ['src/lib/c.tsx:5:6', 'Stale'],
    );

    const { passed, output } = repo.delete('clasificacion.tsv', 'src/lib');

    expect(passed).toBe(false);
    expect(output).toContain('src/lib/c.tsx:5:6');
    expect(output).not.toContain('src/lib/c.tsx:1:1');
    untouched();
  });
});
