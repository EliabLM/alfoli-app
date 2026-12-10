import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrintButton } from './print-button';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PrintButton', () => {
  it('«Imprimir / guardar PDF» opens the printing of the browser', () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<PrintButton />);
    expect(print).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Imprimir / guardar PDF' }));

    expect(print).toHaveBeenCalledOnce();
  });
});
