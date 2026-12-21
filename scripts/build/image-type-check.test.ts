import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';

const read = (tsconfigPath: string) => {
  const { config } = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config, ts.sys, resolve('.'), undefined, resolve(tsconfigPath));
};

const local = (file: string) => relative(resolve('.'), file);

const leftOutOfTheImage = readFileSync('.dockerignore', 'utf8')
  .split('\n')
  .filter((line) => /^[\w-]+$/.test(line));

const testOnly = (file: string) => /^(e2e\/|scripts\/verify\/|playwright\.config\.ts$)|\.test\.tsx?$/.test(file);

describe('la revisión de tipos del build de producción', () => {
  it('no llega, ni por un import, a pruebas, a scripts/verify ni a lo que la imagen deja fuera', () => {
    const { fileNames, options } = read(nextConfig.typescript?.tsconfigPath ?? 'tsconfig.json');
    const checked = ts
      .createProgram(fileNames, { ...options, noLib: true, types: [] })
      .getSourceFiles()
      .map((source) => local(source.fileName))
      .filter((file) => !file.startsWith('node_modules/') && !file.startsWith('.next/'));
    const forbidden = checked.filter((file) => testOnly(file) || leftOutOfTheImage.includes(file.split('/')[0]!));

    expect(checked).toContain('src/instrumentation.ts');
    expect(forbidden).toEqual([]);
  }, 60_000);

  it('deja a pnpm lint la revisión de e2e, scripts/verify, las pruebas y playwright.config.ts', () => {
    const checked = read('tsconfig.json').fileNames.map(local);

    expect(checked).toContain('e2e/fixtures.ts');
    expect(checked).toContain('scripts/verify/cli.ts');
    expect(checked).toContain('scripts/build/image-type-check.test.ts');
    expect(checked).toContain('playwright.config.ts');
  });
});
