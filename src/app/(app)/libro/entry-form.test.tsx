import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryForm, type EntryKind } from './entry-form';

// The form takes its actions as props; the module they come from is never loaded.
vi.mock('./actions', () => ({}));

afterEach(cleanup);

const NOTHING = { date: '2026-12-08', concept: '', amount: '', fundId: '', channel: 'CASH', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };

/** The panel of "Registrar movimiento", with the tabs of the phone. */
function Panel({ onDone }: { onDone: () => void }) {
  const [type, setType] = useState<EntryKind>('INCOME');
  const save = async () => ({ error: null, done: 1 });
  return (
    <EntryForm
      type={type}
      onTypeChange={setType}
      initial={NOTHING}
      funds={[{ id: 'f1', name: 'Diezmos', kind: 'TITHES' }]}
      ministries={[]}
      lineItems={[]}
      members={[{ id: 'm1', name: 'Ana Prueba', type: 'PERSON', active: true }]}
      actions={{ INCOME: save, EXPENSE: save }}
      label="Registrar"
      layout="sheet"
      footer={() => <button type="submit">Guardar</button>}
      onDone={onDone}
    />
  );
}

describe('EntryForm', () => {
  it('reports a saved tithe once, also after going to Gasto and back to Ingreso', async () => {
    const onDone = vi.fn();
    render(<Panel onDone={onDone} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmos' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Miembro que diezma' }), { target: { value: 'ana' } });
    fireEvent.click(screen.getByRole('option', { name: /Ana Prueba/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Ingreso' }));

    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
