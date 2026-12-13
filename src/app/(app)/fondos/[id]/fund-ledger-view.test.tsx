import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { FormState } from '../../form-state';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView, type OutflowActions } from './fund-ledger-view';

const address = vi.hoisted(() => ({ query: '' }));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-dd',
  useSearchParams: () => new URLSearchParams(address.query),
}));

const base = { reconciled: false, reversed: false, reversible: false, reversal: null };
const ROWS: FundLedgerRow[] = [
  { ...base, id: 'o-2', source: 'OUTFLOW', type: 'OUTFLOW', date: '2026-12-07', concept: 'Baterista: Luis Pérez', amount: 8_000_000n, in: null, out: 8_000_000n, balance: 6_000_000n },
  { ...base, id: 'o-1', source: 'OUTFLOW', type: 'OUTFLOW', date: '2026-12-06', concept: 'Líder de alabanza: Ana Gómez', amount: 15_000_000n, in: null, out: 15_000_000n, balance: 14_000_000n },
  { ...base, id: 'e-old', source: 'ENTRY', type: 'EXPENSE', date: '2026-12-01', concept: 'Pago viejo del libro', amount: 1_000_000n, in: null, out: 1_000_000n, balance: 29_000_000n, reconciled: true, reversible: true },
  { ...base, id: 'e-pend', source: 'ENTRY', type: 'EXPENSE', date: '2026-11-30', concept: 'Gasto pendiente', amount: 1_000_000n, in: null, out: 1_000_000n, balance: 30_000_000n },
  {
    ...base,
    id: 'e-t1',
    source: 'ENTRY',
    type: 'FUND_TRANSFER',
    date: '2026-11-19',
    concept: 'Traslado al Diezmo de diezmos · quincena del 15 de noviembre',
    amount: 31_000_000n,
    in: 31_000_000n,
    out: null,
    balance: 31_000_000n,
    reconciled: true,
    reversible: true,
  },
];

afterEach(cleanup);
beforeEach(() => {
  address.query = '';
  window.confirm = () => true;
});

function server(answers: Partial<Record<keyof OutflowActions, FormState>> = {}) {
  const sent: { action: keyof OutflowActions; form: Record<string, FormDataEntryValue> }[] = [];
  let done = 0;
  const action = (name: keyof OutflowActions) => async (_state: FormState, form: FormData) => {
    sent.push({ action: name, form: Object.fromEntries(form) });
    return answers[name] ?? { error: null, done: ++done };
  };
  const actions: OutflowActions = { record: action('record'), edit: action('edit'), remove: action('remove') };
  return { actions, sent };
}

function renderView({ canWrite = true, active = true, rows = ROWS, balance = 6_000_000n, negative = false, answers = {} } = {} as {
  canWrite?: boolean;
  active?: boolean;
  rows?: FundLedgerRow[];
  balance?: bigint;
  negative?: boolean;
  answers?: Partial<Record<keyof OutflowActions, FormState>>;
}) {
  const fake = server(answers);
  const fund = { id: 'f-dd', name: 'Diezmo de diezmos', active };
  render(
    <FundLedgerView
      fund={fund}
      initial={fundBook(rows, { balance, negative })}
      load={async () => fundBook(rows, { balance, negative })}
      canWrite={canWrite}
      today="2026-12-11"
      actions={fake.actions}
    />,
  );
  return fake;
}

const movement = (concept: string) => within(screen.getByRole('listitem', { name: concept }));
const form = () => within(screen.getByRole('form', { name: /salida/i }));
const field = (label: string) => form().getByLabelText(label) as HTMLInputElement;

describe('the ledger of a fund (issue 170)', () => {
  it('shows the fund, its balance and each movement with what came in, what went out and the balance after it', () => {
    renderView();

    expect(screen.getByRole('heading', { level: 1, name: 'Diezmo de diezmos' })).toBeTruthy();
    expect(screen.getByText('Saldo del fondo').parentElement!.textContent).toContain('$60.000');
    expect(screen.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Baterista: Luis Pérez',
      'Líder de alabanza: Ana Gómez',
      'Pago viejo del libro',
      'Gasto pendiente',
      'Traslado al Diezmo de diezmos · quincena del 15 de noviembre',
    ]);
    expect(movement('Baterista: Luis Pérez').getByText('Sale $80.000')).toBeTruthy();
    expect(movement('Baterista: Luis Pérez').getByText('Saldo $60.000')).toBeTruthy();
    expect(movement('Traslado al Diezmo de diezmos · quincena del 15 de noviembre').getByText('Entra $310.000')).toBeTruthy();
    expect(movement('Pago viejo del libro').getByText('Del libro · Conciliado')).toBeTruthy();
  });

  it('says so when the fund is below zero, and when it has no movements', () => {
    renderView({ rows: [], balance: -5_000_000n, negative: true });

    expect(screen.getByText('El fondo quedó en negativo. Revise las salidas.')).toBeTruthy();
    expect(screen.getByText('Este fondo todavía no tiene movimientos.')).toBeTruthy();
  });

  it('shows the pastor no form and no button that writes', () => {
    renderView({ canWrite: false });

    expect(screen.queryByRole('form')).toBeNull();
    for (const name of ['Repetir', 'Corregir', 'Borrar']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('link', { name: /Anular|Editar/ })).toBeNull();
  });

  it('of a deactivated fund has no form and no button that touches its outflows, and says why', () => {
    renderView({ active: false, balance: 0n });

    expect(screen.queryByRole('form')).toBeNull();
    for (const name of ['Repetir', 'Corregir', 'Borrar']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByText('Este fondo está desactivado: reactívelo en Fondos para registrar o corregir salidas.')).toBeTruthy();
    expect(movement('Baterista: Luis Pérez').getByText('Sale $80.000')).toBeTruthy();
  });

  it('records an outflow dated today by default, and says that no entries are recorded here', async () => {
    const { sent } = renderView();

    expect(screen.getByText('Aquí solo se registran salidas: la plata del fondo entra por el reparto.')).toBeTruthy();
    expect(field('Fecha').value).toBe('2026-12-11');
    fireEvent.change(field('Concepto'), { target: { value: 'Ayuda a una familia' } });
    fireEvent.change(field('Monto'), { target: { value: '50000' } });
    fireEvent.click(form().getByRole('button', { name: 'Registrar salida' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ action: 'record', form: { fundId: 'f-dd', date: '2026-12-11', concept: 'Ayuda a una familia', amount: '50.000', submissionId: expect.any(String) } });
    expect((await screen.findByRole('status')).textContent).toContain('Se registró la salida.');
  });

  it('shows the warning of a fund left below zero, as the outflow was saved anyway', async () => {
    renderView({ answers: { record: { error: null, done: 1, warnings: ['Esta salida deja el fondo «Diezmo de diezmos» en −$10.000.'] } } });

    fireEvent.change(field('Concepto'), { target: { value: 'Ayuda' } });
    fireEvent.change(field('Monto'), { target: { value: '70000' } });
    fireEvent.click(form().getByRole('button', { name: 'Registrar salida' }));

    expect((await screen.findByRole('status')).textContent).toContain('Esta salida deja el fondo «Diezmo de diezmos» en −$10.000.');
  });

  it('«Repetir» copies an outflow with today as its date, and the amount can change before saving', async () => {
    const { sent } = renderView();

    fireEvent.click(movement('Baterista: Luis Pérez').getByRole('button', { name: 'Repetir' }));
    expect([field('Fecha').value, field('Concepto').value, field('Monto').value]).toEqual(['2026-12-11', 'Baterista: Luis Pérez', '80.000']);
    fireEvent.change(field('Monto'), { target: { value: '90000' } });
    fireEvent.click(form().getByRole('button', { name: 'Registrar salida' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ action: 'record', form: { fundId: 'f-dd', date: '2026-12-11', concept: 'Baterista: Luis Pérez', amount: '90.000', submissionId: expect.any(String) } });
  });

  it('«Corregir» opens the outflow as it is saved, and «Cancelar» goes back to a new one', async () => {
    const { sent } = renderView();

    fireEvent.click(movement('Líder de alabanza: Ana Gómez').getByRole('button', { name: 'Corregir' }));
    expect(form().getByRole('heading', { name: 'Corregir salida' })).toBeTruthy();
    expect([field('Fecha').value, field('Concepto').value, field('Monto').value]).toEqual(['2026-12-06', 'Líder de alabanza: Ana Gómez', '150.000']);
    fireEvent.change(field('Monto'), { target: { value: '120000' } });
    fireEvent.click(form().getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ action: 'edit', form: { outflowId: 'o-1', fundId: 'f-dd', date: '2026-12-06', concept: 'Líder de alabanza: Ana Gómez', amount: '120.000' } });
    expect((await screen.findByRole('status')).textContent).toContain('Se corrigió la salida.');
    expect(form().getByRole('heading', { name: 'Registrar salida' })).toBeTruthy();

    fireEvent.click(movement('Baterista: Luis Pérez').getByRole('button', { name: 'Corregir' }));
    fireEvent.click(form().getByRole('button', { name: 'Cancelar' }));
    expect([field('Concepto').value, field('Monto').value]).toEqual(['', '']);
  });

  it('deletes an outflow', async () => {
    const { sent } = renderView();

    fireEvent.click(movement('Baterista: Luis Pérez').getByRole('button', { name: 'Borrar' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ action: 'remove', form: { outflowId: 'o-2', fundId: 'f-dd' } });
  });

  it('sends an old entry of the book to be reversed or corrected there, as before', () => {
    renderView();

    expect(movement('Pago viejo del libro').getByRole('link', { name: 'Anular' }).getAttribute('href')).toBe('/libro/e-old/anular?fondo=f-dd');
    expect(movement('Gasto pendiente').getByRole('link', { name: 'Editar' }).getAttribute('href')).toBe('/libro/e-pend/editar?fondo=f-dd');
    expect(movement('Pago viejo del libro').queryByRole('button')).toBeNull();
  });

  it('takes the fund and its filters along, to come back to them (issue 319)', () => {
    address.query = 'desde=2026-11-01&hasta=2026-12-31&sentido=sale&otro=x';
    renderView();

    expect(movement('Pago viejo del libro').getByRole('link', { name: 'Anular' }).getAttribute('href')).toBe(
      '/libro/e-old/anular?fondo=f-dd&desde=2026-11-01&hasta=2026-12-31&sentido=sale',
    );
    expect(movement('Gasto pendiente').getByRole('link', { name: 'Editar' }).getAttribute('href')).toBe(
      '/libro/e-pend/editar?fondo=f-dd&desde=2026-11-01&hasta=2026-12-31&sentido=sale',
    );
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  function open() {
    const fake = server();
    const load = vi.fn(async () => fundBook(ROWS, { balance: 6_000_000n }));
    render(
      <FundLedgerView
        fund={{ id: 'f-dd', name: 'Diezmo de diezmos', active: true }}
        initial={fundBook(ROWS, { balance: 6_000_000n })}
        load={load}
        canWrite
        today="2026-12-11"
        actions={fake.actions}
      />,
    );
    expect(load).toHaveBeenCalledTimes(1);
    return { load };
  }
  const reloaded = async (load: ReturnType<typeof open>['load'], times: number) => {
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1 + times));
    await screen.findByRole('listitem', { name: 'Baterista: Luis Pérez' });
    expect(load).toHaveBeenCalledTimes(1 + times);
  };

  it('registrar una salida pide el libro una vez por salida', async () => {
    const { load } = open();

    for (const attempt of [1, 2]) {
      fireEvent.change(field('Concepto'), { target: { value: 'Ayuda inventada' } });
      fireEvent.change(field('Monto'), { target: { value: '50000' } });
      fireEvent.click(form().getByRole('button', { name: 'Registrar salida' }));
      await reloaded(load, attempt);
      await waitFor(() => expect(field('Concepto').value).toBe(''));
    }
  });

  it('borrar una salida pide el libro una vez por borrado', async () => {
    const { load } = open();

    for (const attempt of [1, 2]) {
      fireEvent.click(movement('Baterista: Luis Pérez').getByRole('button', { name: 'Borrar' }));
      await reloaded(load, attempt);
    }
  });
});
