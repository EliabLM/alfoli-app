import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULE_ID } from './no-comments';
import { createTestProject, type TestProject } from './test-project';

const baseline = (counts: Record<string, number>) =>
  JSON.stringify(Object.fromEntries(Object.entries(counts).map(([file, count]) => [file, { [RULE_ID]: { count } }])));

describe('el total de la base frente a main', { timeout: 30_000 }, () => {
  let project: TestProject;

  beforeEach(() => {
    project = createTestProject({ 'eslint-suppressions.json': baseline({ 'a.js': 2, 'b.js': 1 }) });
  });

  afterEach(() => project.destroy());

  it('puede bajar o repartirse distinto, pero no subir', () => {
    project.write('eslint-suppressions.json', baseline({ 'a.js': 1 }));
    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: true });

    project.write('eslint-suppressions.json', baseline({ 'renamed.js': 3 }));
    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: true });

    project.write('eslint-suppressions.json', baseline({ 'a.js': 2, 'b.js': 2 }));
    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: false, output: expect.stringMatching(/de 3 a 4/) });
  });

  it('pasa en el PR que trae la regla, cuando main todavía no tiene base', () => {
    const base = project.read('eslint-suppressions.json');
    project.remove('eslint-suppressions.json');
    project.commit();
    project.write('eslint-suppressions.json', base);

    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: true });
  });

  it('cuenta cero si main ya tiene la regla y borró su base', () => {
    const base = project.read('eslint-suppressions.json');
    project.remove('eslint-suppressions.json');
    project.write('scripts/lint/no-comments.ts', 'export {};\n');
    project.commit();
    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: true });

    project.write('eslint-suppressions.json', base);
    expect(project.checkBaseline('HEAD')).toMatchObject({ passed: false, output: expect.stringMatching(/de 0 a 3/) });
  });

  it.each([
    ['no se da', []],
    ['no existe', ['no-such-ref']],
  ])('falla y lo dice si el commit para comparar %s', (_, args) => {
    expect(project.checkBaseline(...args)).toMatchObject({ passed: false, output: expect.stringContaining('No hay un commit') });
  });
});
