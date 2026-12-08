import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Transfers } from './transfers';

const REFUSAL = 'El concepto debe tener como máximo 200 caracteres.';

vi.mock('./actions', () => ({
  recordCountTransferAction: async () => ({ error: 'El concepto debe tener como máximo 200 caracteres.', done: 0 }),
}));
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

describe('the kind of a refused transfer of the count (#147)', () => {
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

  it('keeps «Ofrenda» checked', async () => {
    render(
      <Transfers
        reconciliationId="r1"
        transfers={{ lines: [], total: 0n, tithes: 0n, offerings: 0n, others: 0n }}
        members={[]}
        canWrite
        reloading={{ status: 'ready', retry: vi.fn() }}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(radio('Ofrenda'));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));
    await screen.findByText(REFUSAL);

    expect({ tithe: radio('Diezmo').checked, offering: radio('Ofrenda').checked }).toEqual({ tithe: false, offering: true });
  });
});
