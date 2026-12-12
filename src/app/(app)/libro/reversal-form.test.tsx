import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReversalForm } from './[id]/anular/reversal-form';
import { reverseEntryAction } from './actions';

vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./actions', () => ({ reverseEntryAction: vi.fn() }));

afterEach(cleanup);

describe('anular un movimiento sin conexión (issue 281)', () => {
  it('dice que no se anuló y conserva el motivo', async () => {
    vi.mocked(reverseEntryAction).mockRejectedValue(new TypeError('Failed to fetch'));
    render(<ReversalForm entryId="e1" returnTo="/libro" />);
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Motivo inventado' } });

    fireEvent.click(screen.getByRole('button', { name: 'Anular movimiento' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No se anuló. Revise la conexión e intente de nuevo.');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Motivo').value).toBe('Motivo inventado');
  });
});
