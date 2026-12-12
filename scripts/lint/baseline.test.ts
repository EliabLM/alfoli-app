import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULE_ID } from './no-comments';
import { createTestProject, type TestProject } from './test-project';

const baseline = (count: number) => JSON.stringify({ 'old.js': { [RULE_ID]: { count } } });

describe('la base de comentarios', { timeout: 30_000 }, () => {
  let project: TestProject;

  beforeEach(() => {
    project = createTestProject({
      'old.js': '// uno\n// dos\nexport const a = 1;\n',
      'eslint-suppressions.json': baseline(2),
    });
  });

  afterEach(() => project.destroy());

  it('deja pasar los comentarios que ya estaban y rechaza uno de más en el mismo archivo', () => {
    expect(project.eslint()).toMatchObject({ passed: true });

    project.write('old.js', '// uno\n// dos\nexport const a = 1; // tres\n');

    expect(project.eslint()).toMatchObject({ passed: false, output: expect.stringContaining('old.js') });
  });

  it('rechaza un comentario en un archivo nuevo', () => {
    project.write('new.js', '// uno\nexport const b = 1;\n');

    const { passed, output } = project.eslint();

    expect(passed).toBe(false);
    expect(output).toContain('new.js');
    expect(output).not.toContain('old.js');
  });

  it('exige bajar la base al borrar un comentario, y después no deja volver a ponerlo', () => {
    expect(project.eslint()).toMatchObject({ passed: true });

    project.write('old.js', '// uno\nexport const a = 1;\n');
    expect(project.eslint()).toMatchObject({ passed: false });

    expect(project.eslint('--prune-suppressions')).toMatchObject({ passed: true });
    expect(project.eslint()).toMatchObject({ passed: true });

    project.write('old.js', '// uno\n// dos\nexport const a = 1;\n');
    expect(project.eslint()).toMatchObject({ passed: false });
  });
});
