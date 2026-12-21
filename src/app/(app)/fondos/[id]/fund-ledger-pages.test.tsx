import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { FormState } from '../../form-state';
import type { PagesRequest } from '../../use-pages';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView } from './fund-ledger-view';
import type { FundBook } from './load-fund-book';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-dd',
  useSearchParams: () => new URLSearchParams(address.query),
}));

beforeEach(() => {
  address.query = '';
  window.confirm = () => true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const row = (index: number): FundLedgerRow => ({
  id: `o-${index}`,
  source: 'OUTFLOW',
  type: 'OUTFLOW',
  date: '2026-12-01',
  concept: `Salida ${index}`,
  amount: 100_000n,
  in: null,
  out: 100_000n,
  balance: BigInt(index) * 100_000n,
  reconciled: false,
  reversed: false,
  reversible: false,
  reversal: null,
});
const rows = (from: number, count: number) => Array.from({ length: count }, (_, index) => row(from - index));
const many = () => fundBook(rows(71, 30), { total: 71, movementCount: 71, nextCursor: 'c-30' });

type Asked = { request: PagesRequest; reply: (value: FundBook) => Promise<void>; fail: () => Promise<void> };

function open(initial: FundBook = many(), { canWrite = true, record = undefined as undefined | ((form: FormData) => Promise<FormState>) } = {}) {
  const asked: Asked[] = [];
  const load = (request: PagesRequest) =>
    new Promise<FundBook>((resolve, reject) => {
      asked.push({
        request,
        reply: (value) => act(async () => resolve(value)),
        fail: () => act(async () => reject(new TypeError('Failed to fetch'))),
      });
    });
  let done = 0;
  const saved = async (): Promise<FormState> => ({ error: null, done: ++done, savedId: 'o-new' });
  const actions = { record: record ? (_: FormState, form: FormData) => record(form) : saved, edit: saved, remove: saved };
  const view = () => (
    <FundLedgerView
      fund={{ id: 'f-dd', name: 'Fondo inventado', active: true }}
      initial={initial}
      load={load}
      canWrite={canWrite}
      today="2026-12-12"
      actions={actions}
    />
  );
  const { rerender } = render(view());
  const filterBy = (query: string) => {
    address.query = query;
    rerender(view());
  };
  return { asked, filterBy };
}

const list = () => within(screen.getByRole('region', { name: 'Movimientos' }));
const shown = () => list().queryAllByRole('listitem').map((item) => item.getAttribute('aria-label'));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const submit = () => fireEvent.click(within(screen.getByRole('form', { name: 'Registrar salida' })).getByRole('button', { name: 'Registrar salida' }));
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const fill = () => {
  type('Concepto', 'Salida escrita');
  type('Monto', '5000');
};
const bar = () => within(screen.getByRole('group', { name: 'Filtros del libro del fondo' }));

async function loadedTwoPages() {
  const view = open();
  await view.asked[0].reply(many());
  press('Cargar más');
  await view.asked[1].reply(fundBook(rows(41, 30), { total: 71, movementCount: 71, nextCursor: 'c-60' }));
  return view;
}

describe('el libro del fondo por páginas (issue 262)', () => {
  it('muestra 30 y trae las siguientes debajo', async () => {
    const view = open();
    expect(shown()).toHaveLength(30);
    expect(screen.getByRole('status').textContent).toBe('30 de 71 movimientos');
    await view.asked[0].reply(many());

    press('Cargar más');
    expect(view.asked[1].request).toEqual({ query: '', after: 'c-30' });
    await view.asked[1].reply(fundBook(rows(41, 30), { total: 71, movementCount: 71, nextCursor: 'c-60' }));

    expect(shown()).toEqual(rows(71, 60).map((item) => item.concept));
  });

  it('vuelve a pedir al abrirse, para no mostrar una lista vieja', () => {
    const view = open();

    expect(view.asked.map(({ request }) => request)).toEqual([{ query: '', size: 30 }]);
  });
});

describe('los filtros del libro del fondo (issue 262)', () => {
  it('ofrece Fechas, Entra y Sale, y los deja en la dirección', () => {
    const write = vi.spyOn(window.history, 'replaceState');
    open();

    expect(bar().getByRole('button', { name: 'Fechas' })).toBeTruthy();
    fireEvent.click(bar().getByRole('button', { name: 'Sale' }));

    expect(write).toHaveBeenLastCalledWith(null, '', '/fondos/f-dd?sentido=sale');
  });

  it('pide lo que dice la dirección y lo muestra con cuántos quedaron', async () => {
    const view = open();
    view.filterBy('sentido=sale');
    expect(view.asked.at(-1)!.request).toEqual({ query: 'sentido=sale' });
    expect(screen.getByText('Filtrando…')).toBeTruthy();

    await view.asked.at(-1)!.reply(fundBook(rows(2, 2), { movementCount: 71, query: 'sentido=sale', filters: { sides: ['OUT'] } }));

    expect(shown()).toEqual(['Salida 2', 'Salida 1']);
    expect(screen.getByText('2 de 2 movimientos')).toBeTruthy();
    expect(screen.getByText('2 movimientos con estos filtros.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quitar el filtro Sale' })).toBeTruthy();
  });

  it('dice que nada coincide y ofrece quitarlos', () => {
    address.query = 'sentido=entra';
    const write = vi.spyOn(window.history, 'replaceState');
    open(fundBook([], { movementCount: 71, query: 'sentido=entra', filters: { sides: ['IN'] } }));

    expect(screen.getByText('Ningún movimiento del fondo coincide con los filtros.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Quitar filtros' }).at(-1)!);

    expect(write).toHaveBeenLastCalledWith(null, '', '/fondos/f-dd');
  });

  it('no los ofrece en un fondo sin movimientos', () => {
    open(fundBook([]));

    expect(screen.getByText('Este fondo todavía no tiene movimientos.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Filtros del libro del fondo' })).toBeNull();
  });

  it('también los tiene el pastor, sin nada que escriba', () => {
    open(many(), { canWrite: false });

    expect(bar().getByRole('button', { name: 'Entra' })).toBeTruthy();
    expect(screen.queryByRole('form')).toBeNull();
    for (const name of ['Repetir', 'Corregir', 'Borrar']) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('guardar con la lista cargada (issue 262)', () => {
  it('al registrar pide tantas filas como había, baja hasta la guardada y muestra el saldo nuevo', async () => {
    const view = await loadedTwoPages();
    fill();
    submit();
    await waitFor(() => expect(view.asked).toHaveLength(3));

    expect(view.asked[2].request).toEqual({ query: '', size: 60, showing: 'o-new' });
    await view.asked[2].reply(fundBook(rows(72, 60), { total: 72, movementCount: 72, balance: -5_000_000n, negative: true, revision: 2 }));

    expect(shown()).toHaveLength(60);
    expect(screen.getByText('Saldo del fondo').parentElement!.textContent).toContain('−$50.000');
    expect(screen.getByText('El fondo quedó en negativo. Revise las salidas.')).toBeTruthy();
  });

  it('al borrar pide otra vez lo que tenía', async () => {
    const view = await loadedTwoPages();
    fireEvent.click(within(list().getByRole('listitem', { name: 'Salida 71' })).getByRole('button', { name: 'Borrar' }));

    await waitFor(() => expect(view.asked).toHaveLength(3));
    expect(view.asked[2].request).toEqual({ query: '', size: 60 });
  });

  it('si el envío anterior sí había quedado, avisa y vuelve a pedir', async () => {
    const view = open(many(), { record: async () => ({ error: 'El envío anterior sí quedó guardado', done: 0, earlier: true }) });
    fill();
    submit();

    await screen.findByText('El envío anterior sí quedó guardado');
    expect(view.asked).toHaveLength(2);
  });

  it('repetir una salida sin respuesta lleva el mismo envío, también si cambian los filtros (issue 305)', async () => {
    const ids: string[] = [];
    const view = open(many(), {
      record: async (form) => {
        ids.push(String(form.get('submissionId')));
        if (ids.length === 1) throw new TypeError('Failed to fetch');
        return { error: null, done: 1 };
      },
    });
    fill();
    submit();
    await screen.findByRole('alert');
    view.filterBy('sentido=entra');
    await view.asked.at(-1)!.reply(fundBook([], { movementCount: 71, query: 'sentido=entra', filters: { sides: ['IN'] } }));
    submit();
    await waitFor(() => expect(ids).toHaveLength(2));

    expect(ids[1]).toBe(ids[0]);
  });

  it('si no llega lo nuevo, lo dice y deja el formulario', async () => {
    const view = open();
    await view.asked[0].fail();

    expect(screen.getByText('No pudimos cargar los movimientos')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Registrar salida' })).toBeTruthy();
    press('Intentar de nuevo');
    await view.asked[1].reply(many());
    expect(shown()).toHaveLength(30);
  });
});

describe('lo guardado que queda más abajo de lo que hay en pantalla (#431)', () => {
  const justSaved = { ...row(1), id: 'o-new' };
  const saved = { row: justSaved, position: 69 };
  const note = 'Entre los de arriba y el que guardó hay 39 movimientos sin cargar.';
  const item = (name: string) => list().getByRole('listitem', { name });
  const highlighted = () => list().queryAllByRole('listitem').filter((line) => line.className.includes('bg-new-row')).map((line) => line.getAttribute('aria-label'));

  async function afterSaving(answer = fundBook(rows(71, 30), { total: 72, movementCount: 72, nextCursor: 'c-30', saved })) {
    const view = open();
    await view.asked[0].reply(many());
    fill();
    submit();
    await waitFor(() => expect(view.asked).toHaveLength(2));
    await view.asked[1].reply(answer);
    return view;
  }

  it('lo muestra resaltado al final, con su saldo, y dice cuántos faltan en medio', async () => {
    await afterSaving();

    expect(shown()).toHaveLength(31);
    expect(shown().at(-1)).toBe('Salida 1');
    expect(screen.getByText(note)).toBeTruthy();
    expect(highlighted()).toEqual(['Salida 1']);
    expect(item('Salida 1').textContent).toContain('$1.000');
    expect(screen.getByText('31 de 72 movimientos', { selector: '[role="status"]' })).toBeTruthy();
  });

  it('«Cargar más» lo conserva y lo muestra una sola vez cuando llega a él', async () => {
    const view = await afterSaving();

    press('Cargar más');
    await view.asked[2].reply(fundBook(rows(41, 30), { total: 72, movementCount: 72, nextCursor: 'c-60' }));
    expect(shown()).toHaveLength(61);
    expect(shown().at(-1)).toBe('Salida 1');

    press('Cargar más');
    await view.asked[3].reply(fundBook([...rows(11, 10), justSaved], { total: 72, movementCount: 72 }));
    expect(shown().filter((name) => name === 'Salida 1')).toHaveLength(1);
    expect(screen.queryByText(/sin cargar/)).toBeNull();
    expect(highlighted()).toEqual(['Salida 1']);
  });

  it('resalta lo guardado que sí cabe en la página', async () => {
    const page = [{ ...row(72), id: 'o-new' }, ...rows(71, 29)];
    await afterSaving(fundBook(page, { total: 72, movementCount: 72, nextCursor: 'c-30' }));

    expect(highlighted()).toEqual(['Salida 72']);
    expect(screen.queryByText(/sin cargar/)).toBeNull();
  });

  it('sigue pidiéndolo después de borrar otra salida', async () => {
    const view = await afterSaving();

    fireEvent.click(within(item('Salida 71')).getByRole('button', { name: 'Borrar' }));

    await waitFor(() => expect(view.asked).toHaveLength(3));
    expect(view.asked[2].request).toEqual({ query: '', size: 30, showing: 'o-new' });
  });
});
