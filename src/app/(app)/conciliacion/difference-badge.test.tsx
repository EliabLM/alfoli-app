import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DifferenceBadge } from './difference-badge';

afterEach(cleanup);

const source = (file: string) => readFileSync(`src/app/(app)/conciliacion/${file}`, 'utf8');

describe('DifferenceBadge', () => {
  it.each([
    [-2_000_000n, 'Falta $20.000', ['bg-destructive-soft', 'text-destructive']],
    [500_000n, 'Sobra $5.000', ['bg-warning-soft', 'text-warning']],
    [0n, 'Cuadra', ['bg-accent', 'text-accent-foreground']],
    [null, 'Sin anotar', ['bg-muted', 'text-muted-foreground', 'shadow-[inset_0_0_0_1px_var(--border)]']],
  ])('%s reads «%s»', (difference, label, classes) => {
    render(<DifferenceBadge difference={difference} />);
    const badge = screen.getByTestId('difference');
    expect(badge.textContent).toBe(label);
    expect(badge.className.split(' ')).toEqual(expect.arrayContaining(classes));
  });

  it('is not a client reference', () => {
    expect(source('difference-badge.tsx')).not.toMatch(/['"]use client['"]/);
  });

  it('reaches the minutes without going through a client file', () => {
    expect(source('[id]/minutes-control.tsx')).toContain("from '../difference-badge'");
    expect(source('[id]/minutes-control.tsx')).not.toContain('real-money-section');
  });
});
