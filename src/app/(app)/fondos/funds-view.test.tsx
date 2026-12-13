import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FundsOverview } from '@/domain/fund-ledger';
import type { FormState } from '../form-state';
import { FundsView, type FundActions } from './funds-view';

const TITHE = { id: 'f-dd', name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' as const, balance: 41_200_000n, last: 'Entró $144.000 · quincena del 15 de diciembre' };
const CHILDREN = { id: 'f-gi', name: 'Gabinete infantil', kind: 'REGULAR' as const, balance: 38_600_000n, last: 'Entró $150.000 · quincena del 15 de diciembre' };
const MISSIONS = { id: 'f-ms', name: 'Misiones', kind: 'REGULAR' as const, balance: 0n, last: 'Sin movimientos todavía' };
const OVERVIEW: FundsOverview = {
  funds: [TITHE, CHILDREN, MISSIONS],
  inactive: [{ id: 'f-rj', name: 'Retiro de jóvenes', balance: 0n, deactivatedOn: '2026-11-02' }],
  total: 79_800_000n,
};

afterEach(cleanup);

type Write = 'create' | 'rename' | 'change';

function server(overview: FundsOverview, answers: Partial<Record<Write, FormState>>) {
  const sent: { action: Write; form: Record<string, FormDataEntryValue> }[] = [];
  const loads = { count: 0 };
  let done = 0;
  const action = (name: Write) => async (_state: FormState, form: FormData) => {
    sent.push({ action: name, form: Object.fromEntries(form) });
    return answers[name] ?? { error: null, done: ++done };
  };
  const actions: FundActions = {
    create: action('create'),
    rename: action('rename'),
    change: action('change'),
    load: async () => {
      loads.count += 1;
      return overview;
    },
  };
  return { actions, sent, loads };
}

function renderView({ canWrite = true, overview = OVERVIEW, answers = {} }: { canWrite?: boolean; overview?: FundsOverview; answers?: Partial<Record<Write, FormState>> } = {}) {
  const fake = server(overview, answers);
  render(<FundsView overview={overview} canWrite={canWrite} actions={fake.actions} />);
  return fake;
}

const card = (name: string) => screen.getByRole('listitem', { name });
const click = (scope: HTMLElement, name: string | RegExp) => fireEvent.click(within(scope).getByRole('button', { name }));
const toast = () => screen.getByRole('status');

describe('the cards', () => {
  it('show each set-aside fund with its balance and last movement, and open its ledger', () => {
    renderView();

    const link = within(card('Gabinete infantil')).getByRole('link', { name: 'Gabinete infantil: saldo $386.000. Abrir su libro' });
    expect(link.getAttribute('href')).toBe('/fondos/f-gi');
    expect(link.textContent).toContain('$386.000');
    expect(link.textContent).toContain('Entró $150.000 · quincena del 15 de diciembre');
  });

  it('say how many there are and what they hold together', () => {
    renderView();

    expect(screen.getByText('3 fondos apartados')).toBeDefined();
    expect(screen.getByText('En total', { exact: false }).textContent).toBe('En total $798.000');
    expect(screen.getByText(/no entra en la conciliación/)).toBeDefined();
  });

  it('mark the Diezmo de diezmos, which is renamed but not deactivated', () => {
    renderView();

    const tithe = card('Diezmo de diezmos');
    expect(within(tithe).getByText('Recibe el 10 % de los diezmos')).toBeDefined();
    expect(within(tithe).getByText('No se desactiva')).toBeDefined();
    expect(within(tithe).getByRole('button', { name: 'Renombrar' })).toBeDefined();
    expect(within(tithe).queryByRole('button', { name: 'Desactivar' })).toBeNull();
  });

  it('say nothing of a restriction and offer no way to delete', () => {
    renderView();

    expect(screen.queryByText(/restring/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /borrar/i })).toBeNull();
  });

  it('suggest creating a fund when there is only the Diezmo de diezmos', () => {
    renderView({ overview: { funds: [TITHE], inactive: [], total: TITHE.balance } });

    expect(screen.getByText('1 fondo apartado')).toBeDefined();
    expect(screen.getByText(/Por ahora la iglesia solo tiene el Diezmo de diezmos/)).toBeDefined();
  });
});

describe('the pastor', () => {
  it('reads the funds without a form or a button that changes them', () => {
    renderView({ canWrite: false });
    fireEvent.click(screen.getByRole('button', { name: 'Desactivados (1)' }));

    expect(screen.getByRole('link', { name: /^Misiones: saldo \$0/ })).toBeDefined();
    expect(screen.getByText('Retiro de jóvenes')).toBeDefined();
    expect(screen.queryByRole('button', { name: /crear|renombrar|desactivar$|reactivar/i })).toBeNull();
    expect(screen.queryByText('No se desactiva')).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });
});

describe('creating a fund', () => {
  function openDialog() {
    click(document.body, 'Crear fondo');
    return screen.getByRole('dialog', { name: 'Crear fondo' });
  }

  it('asks only for the name and, if it had money, the opening balance, and says its line item is created', async () => {
    const { sent, loads } = renderView();
    const dialog = openDialog();
    expect(within(dialog).getByText('Se crea también su rubro de traslado para el reparto.')).toBeDefined();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();

    fireEvent.change(within(dialog).getByLabelText('Nombre'), { target: { value: 'Ayuda social' } });
    fireEvent.change(within(dialog).getByLabelText(/Saldo inicial \(opcional\)/), { target: { value: '200000' } });
    click(dialog, 'Crear fondo');

    await waitFor(() => expect(toast().textContent).toContain('Se creó el fondo «Ayuda social» y su rubro de traslado. Saldrá en el próximo reparto.'));
    expect(sent).toEqual([{ action: 'create', form: { name: 'Ayuda social', openingBalance: '200.000' } }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loads.count).toBe(1);
  });

  it('keeps what was typed when it is refused, and says why', async () => {
    renderView({ answers: { create: { error: 'Ya hay un fondo con ese nombre. Use otro.', done: 0 } } });
    const dialog = openDialog();

    fireEvent.change(within(dialog).getByLabelText('Nombre'), { target: { value: 'Misiones' } });
    click(dialog, 'Crear fondo');

    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('Ya hay un fondo con ese nombre. Use otro.'));
    expect((within(dialog).getByLabelText('Nombre') as HTMLInputElement).value).toBe('Misiones');
  });
});

describe('renaming', () => {
  it('is done in the card, and says the line item still points to the fund', async () => {
    const { sent } = renderView();

    click(card('Gabinete infantil'), 'Renombrar');
    fireEvent.change(within(card('Gabinete infantil')).getByLabelText('Nuevo nombre'), { target: { value: 'Niños' } });
    click(card('Gabinete infantil'), 'Guardar');

    await waitFor(() => expect(toast().textContent).toContain('Se guardó el nombre. Su rubro de traslado sigue apuntando a este fondo.'));
    expect(sent).toEqual([{ action: 'rename', form: { fundId: 'f-gi', name: 'Niños' } }]);
  });
});

describe('deactivating', () => {
  it('with money, says how much and what to do, and sends nothing', () => {
    const { sent } = renderView();

    click(card('Gabinete infantil'), 'Desactivar');

    expect(within(card('Gabinete infantil')).getByRole('alert').textContent).toContain(
      'No se puede desactivar: el fondo tiene $386.000. Cuando sus salidas lo dejen en $0, podrá desactivarlo.',
    );
    expect(sent).toEqual([]);
    click(card('Gabinete infantil'), 'Cerrar aviso');
    expect(within(card('Gabinete infantil')).queryByRole('alert')).toBeNull();
  });

  it('with nothing, asks first', async () => {
    const { sent } = renderView();

    click(card('Misiones'), 'Desactivar');
    expect(card('Misiones').textContent).toContain(
      '¿Desactivar «Misiones»? Su rubro de traslado deja de salir en el reparto. Puede reactivarlo cuando quiera.',
    );
    expect(sent).toEqual([]);
    click(card('Misiones'), 'Desactivar');

    await waitFor(() =>
      expect(toast().textContent).toContain('Se desactivó «Misiones» y su rubro de traslado. Puede reactivarlo abajo, en Desactivados.'),
    );
    expect(sent).toEqual([{ action: 'change', form: { fundId: 'f-ms', operation: 'deactivate' } }]);
  });

  it('shows why when the server refuses it', async () => {
    renderView({ answers: { change: { error: 'No se puede desactivar: el fondo tiene $1.000.', done: 0 } } });

    click(card('Misiones'), 'Desactivar');
    click(card('Misiones'), 'Desactivar');

    await waitFor(() => expect(within(card('Misiones')).getByRole('alert').textContent).toContain('el fondo tiene $1.000'));
  });
});

describe('the deactivated funds', () => {
  it('stay folded at the end, and are reactivated from there', async () => {
    const { sent } = renderView();
    expect(screen.queryByText('Retiro de jóvenes')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Desactivados (1)' }));
    expect(card('Retiro de jóvenes').textContent).toContain('$0 · Desactivado el 2-nov-2026');
    click(card('Retiro de jóvenes'), 'Reactivar');

    await waitFor(() => expect(toast().textContent).toContain('Se reactivó «Retiro de jóvenes» y su rubro de traslado; vuelve a salir en el reparto.'));
    expect(sent).toEqual([{ action: 'change', form: { fundId: 'f-rj', operation: 'activate' } }]);
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  const reloaded = async (loads: { count: number }, times: number) => {
    await waitFor(() => expect(loads.count).toBe(times));
    await waitFor(() => expect(card('Misiones')).toBeTruthy());
    expect(loads.count).toBe(times);
  };

  it('crear un fondo pide la lista una vez por fondo creado', async () => {
    const { loads } = renderView();

    for (const attempt of [1, 2]) {
      click(document.body, 'Crear fondo');
      const dialog = screen.getByRole('dialog', { name: 'Crear fondo' });
      fireEvent.change(within(dialog).getByLabelText('Nombre'), { target: { value: 'Ayuda social' } });
      click(dialog, 'Crear fondo');
      await reloaded(loads, attempt);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  });

  it('renombrar pide la lista una vez por cambio de nombre', async () => {
    const { loads } = renderView();

    for (const attempt of [1, 2]) {
      click(card('Gabinete infantil'), 'Renombrar');
      click(card('Gabinete infantil'), 'Guardar');
      await reloaded(loads, attempt);
      await waitFor(() => expect(within(card('Gabinete infantil')).queryByLabelText('Nuevo nombre')).toBeNull());
    }
  });

  it('desactivar pide la lista una vez por cambio aceptado', async () => {
    const { loads } = renderView();

    for (const attempt of [1, 2]) {
      click(card('Misiones'), 'Desactivar');
      click(card('Misiones'), 'Desactivar');
      await reloaded(loads, attempt);
      await waitFor(() => expect(card('Misiones').textContent).not.toContain('¿Desactivar'));
    }
  });

  it('un rechazo al desactivar pide la lista una vez por rechazo', async () => {
    const { loads } = renderView({ answers: { change: { error: 'No se puede desactivar.', done: 0 } } });

    for (const attempt of [1, 2]) {
      click(card('Misiones'), 'Desactivar');
      click(card('Misiones'), 'Desactivar');
      await reloaded(loads, attempt);
      click(card('Misiones'), 'Cerrar aviso');
    }
  });

  it('reactivar pide la lista una vez por reactivación', async () => {
    const { loads } = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Desactivados (1)' }));

    for (const attempt of [1, 2]) {
      click(card('Retiro de jóvenes'), 'Reactivar');
      await reloaded(loads, attempt);
    }
  });
});
