import { describe, expect, it } from 'vitest';
import { segmentedItemClassName } from './segmented';

describe('segmentedItemClassName', () => {
  it('raises the chosen option with a 1 px border, which is seen in both themes', () => {
    expect(segmentedItemClassName(true)).toContain('shadow-[0_0_0_1px_var(--border)]');
    expect(segmentedItemClassName(false)).not.toContain('shadow-');
  });
});
