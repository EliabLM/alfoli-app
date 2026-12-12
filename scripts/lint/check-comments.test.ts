import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULE_ID } from './no-comments';
import { createTestProject, type TestProject } from './test-project';

describe('la comprobación de que la regla sigue activa', { timeout: 30_000 }, () => {
  let project: TestProject;

  beforeEach(() => {
    project = createTestProject({
      'old.js': '// uno\nexport const a = 1;\n',
      'eslint-suppressions.json': JSON.stringify({ 'old.js': { [RULE_ID]: { count: 1 } } }),
    });
  });

  afterEach(() => project.destroy());

  it.each([
    ['sin nombre de regla', '/* eslint-disable */'],
    ['de esta regla', `/* eslint-disable ${RULE_ID} */`],
    ['de esta regla por configuración', `/* eslint ${RULE_ID}: "off" */`],
  ])('falla con un eslint-disable %s, que el lint no ve', (_, directive) => {
    expect(project.checkComments()).toMatchObject({ passed: true });

    project.write('new.js', `${directive}\n// uno\nexport const b = 1;\n`);
    project.commit();

    expect(project.eslint()).toMatchObject({ passed: true });
    expect(project.checkComments()).toMatchObject({ passed: false, output: expect.stringContaining('new.js:1') });
  });
});
