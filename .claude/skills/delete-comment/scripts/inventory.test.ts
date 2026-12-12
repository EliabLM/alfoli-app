import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestRepo, type TestRepo } from './test-repo';

describe('el inventario', { timeout: 60_000 }, () => {
  let repo: TestRepo;

  beforeAll(() => {
    repo = createTestRepo({
      'src/lib/a.ts': '/**\n * uno\n * dos\n */\nexport const a = 1; // tres\n',
      'src/lib/directive.ts': '// eslint-disable-next-line no-console\nexport const b = 1;\n',
      'src/app/libro/[id]/page.ts': '// cuatro\nexport const c = 1;\n',
      'src/app/libro/i/page.ts': '// otra zona\nexport const d = 1;\n',
      'src/generated/client.ts': '// generado\nexport const e = 1;\n',
      'prisma/migrations/1/migration.sql': '-- migración\n',
    });
  });

  afterAll(() => repo.destroy());

  it('lista los comentarios de una zona y cuenta las líneas que se irían', () => {
    const { passed, output } = repo.inventory('src/lib');

    expect(passed).toBe(true);
    expect(output).toContain('src/lib/a.ts:1:1\tuno dos\n');
    expect(output).toContain('src/lib/a.ts:5:21\ttres\n');
    expect(output).toContain('2 comentarios en 1 archivo. Se irían 4 líneas.');
    expect(output).not.toMatch(/directive|cuatro/);
  });

  it('toma varias zonas, con corchetes en la ruta', () => {
    const { output } = repo.inventory('src/lib/a.ts', 'src/app/libro/[id]');

    expect(output).toContain('src/app/libro/[id]/page.ts:1:1\tcuatro\n');
    expect(output).toContain('3 comentarios en 2 archivos. Se irían 5 líneas.');
    expect(output).not.toContain('otra zona');
  });

  it('sin argumento toma todo el repo, menos el código generado y las migraciones', () => {
    const { output } = repo.inventory();

    expect(output).toContain('4 comentarios en 3 archivos. Se irían 6 líneas.');
    expect(output).not.toMatch(/generado|migración/);
  });

  it('falla y lo dice si la zona no existe', () => {
    expect(repo.inventory('src/no-existe')).toMatchObject({ passed: false, output: expect.stringContaining('src/no-existe') });
  });
});
