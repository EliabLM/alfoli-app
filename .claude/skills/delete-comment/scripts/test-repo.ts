import { fileURLToPath } from 'node:url';
import { createTestProject } from '../../../../scripts/lint/test-project';

const CONFIG = new URL('../../../../eslint.config.mjs', import.meta.url).href;
const script = (name: string) => fileURLToPath(new URL(`./${name}.ts`, import.meta.url));

export function createTestRepo(files: Record<string, string>) {
  const project = createTestProject({ 'eslint.config.mjs': `export { default } from '${CONFIG}';\n`, ...files });
  return {
    ...project,
    inventory: (...args: string[]) => project.script(script('inventory'), ...args),
    check: (...args: string[]) => project.script(script('check'), ...args),
    delete: (...args: string[]) => project.script(script('delete'), ...args),
    summary: (...args: string[]) => project.script(script('summary'), ...args),
  };
}

export type TestRepo = ReturnType<typeof createTestRepo>;
