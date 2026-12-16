import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NavIconOf } from './nav-icon';

afterEach(cleanup);

const source = (file: string) => readFileSync(`src/app/(app)/${file}`, 'utf8');

describe('NavIconOf', () => {
  it('draws the icon of the section, hidden from screen readers', () => {
    const { container } = render(<NavIconOf icon="ledger" className="size-5" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.classList.contains('lucide-book-open')).toBe(true);
    expect(svg?.classList.contains('size-5')).toBe(true);
  });

  it('is not a client reference', () => {
    expect(source('nav-icon.tsx')).not.toMatch(/['"]use client['"]/);
  });

  it('reaches «Más» without going through a client file', () => {
    expect(source('mas/page.tsx')).toContain("from '../nav-icon'");
    expect(source('mas/page.tsx')).not.toContain('app-nav');
  });
});
