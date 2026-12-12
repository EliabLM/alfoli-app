import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DifferenceBadge } from './real-money-section';

vi.mock('./actions', () => ({ noteRealMoneyAction: vi.fn() }));
vi.mock('../libro/entry-form', () => ({ AmountField: () => null }));

afterEach(cleanup);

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
});
