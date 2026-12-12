import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestRepo, type TestRepo } from './test-repo';

describe('la comprobación de una limpieza', { timeout: 60_000 }, () => {
  let repo: TestRepo;

  beforeEach(() => {
    repo = createTestRepo({
      'src/lib/a.ts': '// uno\nexport const a: number = 1;\n',
      'src/app/b.ts': '// dos\nexport const b = 1;\n',
      'prisma/migrations/1/migration.sql': '-- migración\n',
    });
  });

  afterEach(() => repo.destroy());

  it('pasa si solo se quitaron comentarios, se escribieron ADR y bajó la base', () => {
    repo.write('src/lib/a.ts', 'export const a: number = 1;\n');
    repo.write('docs/adr/0001-uno.md', '# Uno\n');
    repo.write('eslint-suppressions.json', '{}\n');

    expect(repo.check('--base', 'HEAD')).toMatchObject({ passed: true, output: expect.stringContaining('1 archivo') });

    repo.commit();
    expect(repo.check('--base', 'HEAD~1')).toMatchObject({ passed: true, output: expect.stringContaining('1 archivo') });
  });

  it('falla si cambió una línea de código, y dice dónde', () => {
    repo.write('src/lib/a.ts', 'export const a: string = 1;\n');

    expect(repo.check('--base', 'HEAD')).toMatchObject({ passed: false, output: expect.stringContaining('src/lib/a.ts:1 ') });
  });

  it('falla si hay un archivo de código nuevo o borrado', () => {
    repo.write('src/lib/new.ts', 'export {};\n');
    repo.remove('src/app/b.ts');

    const { passed, output } = repo.check('--base', 'HEAD');

    expect(passed).toBe(false);
    expect(output).toContain('src/lib/new.ts');
    expect(output).toContain('src/app/b.ts');
  });

  it('falla si cambió una migración', () => {
    repo.write('prisma/migrations/1/migration.sql', 'select 1;\n');

    expect(repo.check('--base', 'HEAD')).toMatchObject({ passed: false, output: expect.stringContaining('migration.sql') });
  });

  it('con una zona, solo mira esa zona', () => {
    repo.write('src/lib/a.ts', 'export const a: number = 1;\n');
    repo.write('src/app/b.ts', 'export const b = 2;\n');

    expect(repo.check('--base', 'HEAD', 'src/lib')).toMatchObject({ passed: true });
    expect(repo.check('--base', 'HEAD', 'src/lib', 'src/app')).toMatchObject({ passed: false });
  });

  it('falla si la zona no existe', () => {
    expect(repo.check('--base', 'HEAD', 'src/otra')).toMatchObject({ passed: false, output: expect.stringContaining('src/otra') });
  });

  it('falla si no hay un commit para comparar', () => {
    expect(repo.check('--base', 'no-existe')).toMatchObject({ passed: false, output: expect.stringContaining('no-existe') });
  });
});
