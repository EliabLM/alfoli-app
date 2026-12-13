import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormState } from '../form-state';
import { AccountsView, type AccountActions } from './accounts-view';

const account = (id: string, name: string, balance: bigint, active = true) => ({
  id,
  name,
  kind: id === 'a-ef' ? ('CASH' as const) : ('REGULAR' as const),
  active,
  balance,
});
const CATALOG = {
  accounts: [
    account('a-ef', 'Efectivo', 205_150_000n),
    account('a-nt', 'Nequi del tesorero', 292_500_000n),
    account('a-np', 'Nequi del pastor', 64_000_000n),
    account('a-ah', 'Cuenta de ahorros', 0n, false),
  ],
  total: 561_650_000n,
};
const EXPLAINED = 'Aquí se registra el efectivo que tienen los pastores. No se renombra ni se desactiva.';

afterEach(cleanup);

function server(answers: Partial<Record<'create' | 'rename' | 'change', FormState>> = {}, load = async () => CATALOG) {
  const sent: Record<string, FormDataEntryValue>[] = [];
  let done = 0;
  const action = (name: 'create' | 'rename' | 'change') => async (_state: FormState, form: FormData) => {
    sent.push(Object.fromEntries(form));
    return answers[name] ?? { error: null, done: ++done };
  };
  const actions: AccountActions = { create: action('create'), rename: action('rename'), change: action('change'), load: vi.fn(load) };
  return { actions, sent };
}

function renderView({ canWrite = true, catalog = CATALOG, ...rest }: { canWrite?: boolean; catalog?: typeof CATALOG } & Partial<ReturnType<typeof server>> = {}) {
  const fake = { ...server(), ...rest };
  render(<AccountsView catalog={catalog} canWrite={canWrite} actions={fake.actions} />);
  return fake;
}

const row = (name: string) => within(screen.getByRole('listitem', { name }));
const press = (name: string, button: string) => fireEvent.click(row(name).getByRole('button', { name: button }));
const toast = async (text: string) => expect((await screen.findByRole('status')).textContent).toContain(text);

describe('Cuentas: the catalog (issue 160)', () => {
  it('says what an account is and lists the active ones apart from the deactivated ones, with their balances', () => {
    renderView();

    expect(screen.getByRole('heading', { level: 1, name: 'Cuentas' })).toBeTruthy();
    expect(
      screen.getByText('Dónde está la plata: el efectivo que tienen los pastores y cada Nequi o cuenta de banco. El fondo dice para qué es la plata; la cuenta, dónde está.'),
    ).toBeTruthy();
    const names = (region: string) => within(screen.getByRole('region', { name: region })).getAllByRole('listitem').map((item) => item.getAttribute('aria-labelledby'));
    expect(names('Activas')).toHaveLength(3);
    expect(names('Desactivadas')).toHaveLength(1);
    expect(row('Nequi del pastor').getByText('$640.000')).toBeTruthy();
    expect(screen.getByTestId('accounts-total').textContent).toContain('$5.616.500');
  });

  it('shows Efectivo as fixed, with no button to rename or deactivate it', () => {
    renderView();

    expect(row('Efectivo').getByText('Fija')).toBeTruthy();
    expect(row('Efectivo').getByText(EXPLAINED)).toBeTruthy();
    expect(row('Efectivo').queryAllByRole('button')).toEqual([]);
  });

  it('offers to rename and deactivate an active account and to reactivate a deactivated one, never to delete', () => {
    renderView();

    expect(row('Nequi del pastor').getAllByRole('button').map((button) => button.textContent)).toEqual(['Renombrar', 'Desactivar']);
    expect(row('Cuenta de ahorros').getAllByRole('button').map((button) => button.textContent)).toEqual(['Reactivar']);
    expect(screen.queryByRole('button', { name: 'Borrar' })).toBeNull();
  });

  it('lets the pastor read it without any form', () => {
    renderView({ canWrite: false });

    expect(screen.getByText('Usted ve las cuentas en modo de solo lectura.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(row('Nequi del pastor').getByText('$640.000')).toBeTruthy();
  });

  it('asks for the digital accounts when there is only Efectivo', () => {
    renderView({ catalog: { accounts: [CATALOG.accounts[0]], total: 0n } });

    expect(screen.getByText('Todavía no hay cuentas digitales activas. Cree una por cada Nequi o cuenta de banco donde llegue plata.')).toBeTruthy();
  });
});

describe('Cuentas: creating one', () => {
  const create = (name: string) => {
    fireEvent.change(screen.getByLabelText('Nombre de la cuenta nueva'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  };

  it('sends the name, says so, empties the form and loads the list again', async () => {
    const { actions, sent } = renderView();

    create('Nequi de la iglesia');

    await toast('Se creó «Nequi de la iglesia». Ya puede elegirla al registrar.');
    expect(sent).toEqual([{ name: 'Nequi de la iglesia' }]);
    expect(screen.getByLabelText<HTMLInputElement>('Nombre de la cuenta nueva').value).toBe('');
    expect(actions.load).toHaveBeenCalled();
  });

  it('keeps the name and says why when it is refused', async () => {
    const error = 'Ya hay una cuenta «Nequi del pastor». Use otro nombre.';
    renderView(server({ create: { error, done: 0 } }));

    create('nequi del Pastor');

    expect((await screen.findByRole('alert')).textContent).toBe(error);
    expect(screen.getByLabelText<HTMLInputElement>('Nombre de la cuenta nueva').value).toBe('nequi del Pastor');
  });
});

describe('Cuentas: changing one', () => {
  it('renames it', async () => {
    const { sent } = renderView();

    press('Nequi del pastor', 'Renombrar');
    fireEvent.change(screen.getByLabelText('Nuevo nombre'), { target: { value: 'Nequi de la pastora' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await toast('Se cambió el nombre a «Nequi de la pastora».');
    expect(sent).toEqual([{ accountId: 'a-np', name: 'Nequi de la pastora' }]);
    expect(screen.queryByLabelText('Nuevo nombre')).toBeNull();
  });

  it('deactivates it without asking to confirm', async () => {
    const { sent } = renderView();

    press('Nequi del pastor', 'Desactivar');

    await toast('Se desactivó «Nequi del pastor». Ya no aparece al registrar.');
    expect(sent).toEqual([{ accountId: 'a-np', operation: 'deactivate' }]);
  });

  it('reactivates it', async () => {
    const { sent } = renderView();

    press('Cuenta de ahorros', 'Reactivar');

    await toast('Se reactivó «Cuenta de ahorros».');
    expect(sent).toEqual([{ accountId: 'a-ah', operation: 'activate' }]);
  });

  it('explains in the row why one with money is not deactivated, with the way to move it', async () => {
    const error = 'No se puede desactivar: tiene $640.000. Trasládelo primero a otra cuenta.';
    renderView(server({ change: { error, done: 0 } }));

    press('Nequi del pastor', 'Desactivar');

    const alert = await row('Nequi del pastor').findByRole('alert');
    expect(alert.textContent).toContain(error);
    expect(within(alert).getByRole('link', { name: 'Trasladar entre cuentas' }).getAttribute('href')).toBe('/libro/trasladar/a-np');
  });

  it('says it could not load the list, instead of showing the one of before the change', async () => {
    renderView(server({}, async () => Promise.reject(new Error('sin conexión'))));

    press('Nequi del pastor', 'Desactivar');

    expect(await screen.findByText('No pudimos cargar las cuentas')).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  const reloaded = async (actions: AccountActions, times: number) => {
    await vi.waitFor(() => expect(actions.load).toHaveBeenCalledTimes(times));
    await screen.findByLabelText('Nombre de la cuenta nueva');
    expect(actions.load).toHaveBeenCalledTimes(times);
  };

  it('crear una cuenta pide la lista una vez por cuenta creada', async () => {
    const { actions } = renderView();

    for (const attempt of [1, 2]) {
      fireEvent.change(screen.getByLabelText('Nombre de la cuenta nueva'), { target: { value: 'Nequi inventado' } });
      fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
      await reloaded(actions, attempt);
      await vi.waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Nombre de la cuenta nueva').value).toBe(''));
    }
  });

  it('renombrar pide la lista una vez por cambio de nombre', async () => {
    const { actions } = renderView();

    for (const attempt of [1, 2]) {
      press('Nequi del pastor', 'Renombrar');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await reloaded(actions, attempt);
      await vi.waitFor(() => expect(screen.queryByLabelText('Nuevo nombre')).toBeNull());
    }
  });

  it('desactivar pide la lista una vez por cambio aceptado', async () => {
    const { actions } = renderView();

    for (const attempt of [1, 2]) {
      press('Nequi del pastor', 'Desactivar');
      await reloaded(actions, attempt);
    }
  });

  it('un cambio rechazado pide la lista una vez por rechazo', async () => {
    const fake = server();
    const actions: AccountActions = { ...fake.actions, change: async () => ({ error: 'No se puede desactivar.', done: 0 }) };
    renderView({ ...fake, actions });

    for (const attempt of [1, 2]) {
      press('Nequi del pastor', 'Desactivar');
      await reloaded(actions, attempt);
    }
  });
});
