import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { FormState } from '../../form-state';
import { UNSURE_IF_SAVED } from '../../or-offline';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView } from './fund-ledger-view';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-1',
  useSearchParams: () => new URLSearchParams(),
}));

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const submit = () => fireEvent.click(within(screen.getByRole('form', { name: 'Registrar salida' })).getByRole('button', { name: 'Registrar salida' }));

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

const renderView = (record: (state: FormState, form: FormData) => Promise<FormState> = offline) =>
  render(
    <FundLedgerView
      fund={{ id: 'f-1', name: 'Fondo inventado', active: true }}
      initial={fundBook([ROW], { balance: 900_000n })}
      load={async () => fundBook([ROW], { balance: 900_000n })}
      canWrite
      today="2026-12-12"
      actions={{ record, edit: offline, remove: offline }}
    />,
  );

beforeEach(() => {
  window.confirm = () => true;
});
afterEach(cleanup);

describe('registrar una salida sin conexión (issue 302)', () => {
  it('invita a guardarlo otra vez y conserva lo escrito (issue 305)', async () => {
    renderView();
    type('Concepto', 'Concepto escrito');
    type('Monto', '5000');
    submit();

    expect(await alert()).toBe(UNSURE_IF_SAVED);
    expect(value('Concepto')).toBe('Concepto escrito');
    expect(value('Monto')).toBe('5.000');
  });

  it('repite con el mismo identificador y el siguiente envío lleva otro (issue 305)', async () => {
    const ids: string[] = [];
    renderView(async (_state, form) => {
      ids.push(String(form.get('submissionId') ?? ''));
      if (ids.length === 1) throw new TypeError('Failed to fetch');
      return { error: null, done: ids.length };
    });
    type('Concepto', 'Concepto escrito');
    type('Monto', '5000');
    submit();
    await screen.findByRole('alert');
    submit();
    await waitFor(() => expect(value('Concepto')).toBe(''));
    type('Concepto', 'Concepto escrito');
    type('Monto', '5000');
    submit();
    await waitFor(() => expect(ids).toHaveLength(3));

    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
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
