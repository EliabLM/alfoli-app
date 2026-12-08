import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryForm, type EntryKind } from './entry-form';

// The form takes its actions as props; the module they come from is never loaded.
vi.mock('./actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const NOTHING = { date: '2026-12-08', concept: '', amount: '', fundId: '', channel: 'CASH', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };

/** The panel of "Registrar movimiento", with the tabs of the phone. */
function Panel({ onDone, incomeDate }: { onDone: () => void; incomeDate?: string }) {
  const [type, setType] = useState<EntryKind>('INCOME');
  const save = async () => ({ error: null, done: 1 });
  return (
    <EntryForm
      type={type}
      onTypeChange={setType}
      initial={NOTHING}
      incomeDate={incomeDate}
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

const HINT = 'Fecha propuesta: la quincena que cerrará la próxima reunión. Puede cambiarla.';

describe('the date of a new entry (spec 113, stories 21 to 25)', () => {
  const date = () => screen.getByLabelText<HTMLInputElement>('Fecha').value;
  const tab = (name: 'Ingreso' | 'Gasto') => fireEvent.click(screen.getByRole('tab', { name }));

  it('proposes the fortnight for an income, saying why, and today for an expense', () => {
    render(<Panel onDone={vi.fn()} incomeDate="2026-12-15" />);
    expect(date()).toBe('2026-12-15');
    expect(screen.getByText(HINT)).toBeTruthy();

    tab('Gasto');
    expect(date()).toBe('2026-12-08');
    expect(screen.queryByText(HINT)).toBeNull();

    tab('Ingreso');
    expect(date()).toBe('2026-12-15');
  });

  it('keeps a date typed by hand, also across the tabs', () => {
    render(<Panel onDone={vi.fn()} incomeDate="2026-12-15" />);
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-04' } });

    tab('Gasto');
    expect(date()).toBe('2026-12-04');
    tab('Ingreso');
    expect(date()).toBe('2026-12-04');
  });

  it('leaves the date of an entry being edited as it is', () => {
    render(<Panel onDone={vi.fn()} />);

    expect(date()).toBe('2026-12-08');
    expect(screen.queryByText(HINT)).toBeNull();
  });
});

describe('the anonymous tithe in the form (spec 113, stories 27 and 28)', () => {
  const concept = () => screen.getByLabelText<HTMLInputElement>('Concepto').value;
  const box = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' });
  const tithes = () => fireEvent.click(screen.getByRole('radio', { name: 'Diezmos' }));

  it('writes «Diezmo anónimo» as the concept, and «Diezmo» again when unmarked', () => {
    render(<Panel onDone={vi.fn()} />);
    tithes();

    fireEvent.click(box());
    expect(concept()).toBe('Diezmo anónimo');
    expect(document.activeElement).toBe(screen.getByLabelText('Monto'));

    fireEvent.click(box());
    expect(concept()).toBe('Diezmo');
  });

  it('is saved without a member, and the next tithe starts unmarked', async () => {
    const onDone = vi.fn();
    render(<Panel onDone={onDone} />);
    tithes();
    fireEvent.click(box());
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(box().checked).toBe(false));
    expect(concept()).toBe('Diezmo');
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Miembro que diezma' }));
  });
});

describe('the fund and the channel of an entry (#147)', () => {
  const FUNDS = [
    { id: 'f1', name: 'Protemplo', kind: 'REGULAR' as const },
    { id: 'f2', name: 'Eventos', kind: 'REGULAR' as const },
  ];
  const REFUSAL = 'El concepto debe tener como máximo 200 caracteres.';
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
  const checked = () => screen.getAllByRole<HTMLInputElement>('radio').filter((input) => input.checked).map((input) => input.value);

  function Form({ initial = NOTHING }: { initial?: typeof NOTHING }) {
    const [type, setType] = useState<EntryKind>('INCOME');
    const refuse = async () => ({ error: REFUSAL, done: 0 });
    return (
      <EntryForm
        type={type}
        onTypeChange={setType}
        initial={initial}
        funds={FUNDS}
        ministries={[]}
        lineItems={[]}
        members={[]}
        actions={{ INCOME: refuse, EXPENSE: refuse }}
        label="Registrar"
        layout="sheet"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />
    );
  }

  async function refusedWith(fund: string, channel: string) {
    fireEvent.click(radio(fund));
    fireEvent.click(radio(channel));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'Ingreso inventado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText(REFUSAL);
  }

  it('stay as chosen after a refused new entry', async () => {
    render(<Form />);
    await refusedWith('Protemplo', 'Transferencia');
    expect(checked()).toEqual(['f1', 'TRANSFER']);
  });

  it('stay as chosen after a refused correction, not as the entry had them', async () => {
    render(<Form initial={{ ...NOTHING, fundId: 'f1', channel: 'CASH' }} />);
    await refusedWith('Eventos', 'Transferencia');
    expect(checked()).toEqual(['f2', 'TRANSFER']);
  });

  it('leave no fund checked after going to the other kind', () => {
    render(<Form />);
    fireEvent.click(radio('Protemplo'));
    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    expect(checked()).toEqual(['CASH']);
  });
});
