import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIRECTIVE = /eslint-disable[^\n]*react-hooks\/exhaustive-deps/g;

const sources = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join(folder, file));

describe('react-hooks/exhaustive-deps (issue 269)', () => {
  it('no se apaga en ningún archivo de la app', () => {
    const disabled = sources('src').flatMap((file) =>
      (readFileSync(file, 'utf8').match(DIRECTIVE) ?? []).map(() => file),
    );

    expect(disabled).toEqual([]);
  });
});
