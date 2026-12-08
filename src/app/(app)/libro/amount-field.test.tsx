import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AmountField } from './entry-form';

// The form of the same module calls server actions, which a component test cannot load.
vi.mock('./actions', () => ({}));

afterEach(cleanup);

describe('AmountField', () => {
  it('writes its help in the grey of help of the Design, as the other fields do', () => {
    render(<AmountField value="" onChange={vi.fn()} />);

    const amount = screen.getByLabelText('Monto');
    expect(amount.className.split(' ')).toContain('placeholder:text-muted-foreground');
  });
});
