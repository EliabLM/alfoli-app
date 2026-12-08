import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemberPicker } from './entry-form';

// The form of the same module calls server actions, which a component test cannot load.
vi.mock('./actions', () => ({}));

afterEach(cleanup);

describe('MemberPicker', () => {
  it('writes its help in the grey of help of the Design, as the other fields do', () => {
    render(<MemberPicker members={[]} member={null} onPick={vi.fn()} />);

    const search = screen.getByPlaceholderText('Escriba el nombre o el apellido');
    expect(search.className.split(' ')).toContain('placeholder:text-muted-foreground');
  });
});
