import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULE_ID } from '../../../../scripts/lint/no-comments';
import { createTestRepo, type TestRepo } from './test-repo';

const baseline = (count: number) => JSON.stringify({ 'src/lib/a.ts': { [RULE_ID]: { count } } });

describe('el resumen para el PR', { timeout: 60_000 }, () => {
  let repo: TestRepo;

  beforeEach(() => {
    repo = createTestRepo({
      'src/lib/a.ts': '/**\n * uno\n */\nexport const a = 1; // dos\n// tres\nexport const b = 1;\n// cuatro\n// cinco\n',
      'docs/adr/0001-uno.md': '# Uno\n',
      'docs/adr/0002-dos.md': '# Dos\n',
      'GLOSSARY.md': '# Glosario\n',
      'eslint-suppressions.json': baseline(5),
    });
  });

  afterEach(() => repo.destroy());

  it('cuenta los comentarios por categoría y las líneas, y nombra los issues y los ADR', () => {
    repo.write('docs/adr/0001-uno.md', '# Uno\n\nMás.\n');
    repo.write('docs/adr/0003-tres.md', '# Tres\n');
    repo.write(
      'clasificacion.tsv',
      [
        'src/lib/a.ts:1:1\tDecision Record\tdocs/adr/0003-tres.md, docs/adr/0001-uno.md',
        'src/lib/a.ts:4:21\tExcuse\t#12',
        'src/lib/a.ts:5:1\tExcuse\t#12\t#12',
        'src/lib/a.ts:7:1\tDecision Record\tdocs/adr/0002-dos.md',
        'src/lib/a.ts:8:1\tDecision Record\tGLOSSARY.md',
      ].join('\n'),
    );
    expect(repo.delete('clasificacion.tsv', 'src/lib')).toMatchObject({ passed: true });
    repo.write('eslint-suppressions.json', baseline(1));

    const { passed, output } = repo.summary('clasificacion.tsv', '--base', 'HEAD');

    expect(passed).toBe(true);
    expect(output.split('\n')).toEqual([
      '| Categoría | Comentarios |',
      '| --- | --- |',
      '| Tautology | 0 |',
      '| Stale | 0 |',
      '| Excuse | 2 |',
      '| Decision Record | 3 |',
      '| **Total** | **5** |',
      '',
      '- **Líneas borradas:** 5, en 1 archivo de código.',
      '- **Base del lint:** de 5 a 1.',
      '- **Issues:** #12.',
      '- **ADR creados:** `docs/adr/0003-tres.md`.',
      '- **ADR ampliados:** `docs/adr/0001-uno.md`.',
      '- **Otros documentos:** `GLOSSARY.md`.',
      '- **Ya estaba en:** `docs/adr/0002-dos.md`.',
      '- **Se quedan en la base:** `src/lib/a.ts:5:1` (#12).',
      '',
    ]);
  });

  it('dice que no hubo issues ni ADR', () => {
    repo.write('clasificacion.tsv', 'src/lib/a.ts:1:1\tStale\n');

    expect(repo.summary('clasificacion.tsv', '--base', 'HEAD').output.split('\n').slice(8)).toEqual([
      '- **Líneas borradas:** 0, en 1 archivo de código.',
      '- **Base del lint:** de 5 a 5.',
      '- **Issues:** ninguno.',
      '- **ADR creados:** ninguno.',
      '- **ADR ampliados:** ninguno.',
      '',
    ]);
  });
});
