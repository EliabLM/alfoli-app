import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import { FundLedgerView } from './fund-ledger-view';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const ROW: FundLedgerRow = {
  id: 'o-1',
  source: 'OUTFLOW',
  type: 'OUTFLOW',
  date: '2026-12-06',
  concept: 'Salida inventada',
  amount: 500_000n,
  in: null,
  out: 500_000n,
  balance: 900_000n,
  reconciled: false,
  reversed: false,
  reversible: false,
  reversal: null,
};

const renderView = () =>
  render(
    <FundLedgerView
      fund={{ id: 'f-1', name: 'Fondo inventado', active: true }}
      rows={[ROW]}
      balance={900_000n}
      negative={false}
      canWrite
      today="2026-12-12"
      actions={{ record: offline, edit: offline, remove: offline }}
    />,
  );

beforeEach(() => {
  window.confirm = () => true;
});
afterEach(cleanup);

describe('registrar una salida sin conexión (issue 302)', () => {
  it('dice que no se sabe si se guardó y conserva lo escrito', async () => {
    renderView();
    type('Concepto', 'Concepto escrito');
    type('Monto', '5000');
    press('Registrar salida');

    expect(await alert()).toBe('No sabemos si se guardó. Cuando vuelva la conexión, revise si ya aparece antes de repetirlo.');
    expect(value('Concepto')).toBe('Concepto escrito');
    expect(value('Monto')).toBe('5.000');
  });
});

describe('corregir una salida sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva la corrección', async () => {
    renderView();
    press('Corregir');
    type('Concepto', 'Concepto corregido');
    press('Guardar cambios');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(value('Concepto')).toBe('Concepto corregido');
  });
});

describe('borrar una salida sin conexión (issue 302)', () => {
  it('dice que no se borró y deja la salida', async () => {
    renderView();
    press('Borrar');

    expect(await alert()).toBe('No se borró. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole('listitem', { name: 'Salida inventada' })).toBeTruthy();
  });
});
