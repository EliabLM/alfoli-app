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
});
