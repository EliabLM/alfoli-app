import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Tab titles (ALF-34): the root layout holds the template, so a page declares
 * only its name. The screens with data behind an id (acta, editar, anular) are
 * covered here; e2e/titles.spec.ts checks what the browser shows.
 */
const APP_DIR = join(process.cwd(), 'src', 'app');

/** Login and home keep the default title of the app. */
const DEFAULT_TITLE = ['login/page.tsx', '(app)/(home)/page.tsx'];

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return ['page.tsx', 'not-found.tsx'].includes(entry.name) ? [relative(APP_DIR, path).split(sep).join('/')] : [];
  });
}

const titleOf = (file: string) => /title: '([^']*)'/.exec(readFileSync(join(APP_DIR, file), 'utf8'))?.[1];

describe('tab titles', () => {
  it('the root layout sets the default title and the template', () => {
    const layout = readFileSync(join(APP_DIR, 'layout.tsx'), 'utf8');
    expect(layout).toContain("default: 'Alfolí App - Contabilidad para su iglesia'");
    expect(layout).toContain("template: '%s | Alfolí App'");
  });

  it.each(pages(APP_DIR).filter((page) => !DEFAULT_TITLE.includes(page)))('%s declares only its name', (page) => {
    expect(titleOf(page)).toBeTruthy();
    expect(titleOf(page)).not.toContain('Alfolí');
  });

  it.each(DEFAULT_TITLE)('%s keeps the default title', (page) => {
    expect(titleOf(page)).toBeUndefined();
  });
});
