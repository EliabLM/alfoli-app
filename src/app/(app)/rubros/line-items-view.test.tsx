import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '@/domain/catalog';
import type { Fund } from '@/domain/funds';
import type { LineItem } from '@/domain/line-items';
import type { FormState } from '../form-state';
import { LineItemsView, type LineItemActions } from './line-items-view';

/** Invented data: never a line item of the pilot church. */
const fund = (id: string, name: string, kind: Fund['kind'] = 'REGULAR', active = true): Fund => ({
  id,
  name,
  kind,
  active,
  restricted: false,
});
const FUNDS = [
  fund('f-general', 'General', 'GENERAL'),
  fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES'),
  fund('f-kids', 'Gabinete infantil'),
  fund('f-old', 'Fondo viejo', 'REGULAR', false),
];
const ministry = (id: string, name: string, kind: 'REGULAR' | 'ADMINISTRATION' = 'REGULAR', active = true): CatalogItem => ({
  id,
  name,
  kind,
  active,
  protected: kind === 'ADMINISTRATION',
});
const MINISTRIES = [ministry('m-admin', 'Administración', 'ADMINISTRATION'), ministry('m-praise', 'Alabanza'), ministry('m-old', 'Eventos', 'REGULAR', false)];

const lineItem = (id: string, name: string, extra: Partial<LineItem> = {}): LineItem => {
  const kind = extra.kind ?? 'REGULAR';
  return { id, name, active: true, kind, protected: kind !== 'REGULAR', type: 'PAYMENT', ministryId: 'm-admin', toFundId: null, ...extra };
};
const ITEMS = [
  lineItem('r-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES', type: 'TRANSFER', ministryId: null, toFundId: 'f-dd' }),
  lineItem('r-payroll', 'Nómina', { kind: 'PAYROLL' }),
  lineItem('r-rent', 'Arriendo'),
  lineItem('r-kids', 'Niños', { type: 'TRANSFER', ministryId: null, toFundId: 'f-kids' }),
  lineItem('r-others', 'Otros gastos', { kind: 'OTHER_EXPENSES' }),
  lineItem('r-sound', 'Sonido', { ministryId: 'm-praise', active: false }),
];

afterEach(cleanup);

/** The server says yes unless a test gives another answer; `sent` keeps what each form sent. */
function server(answers: Partial<Record<keyof LineItemActions, FormState>> = {}) {
  const sent: Record<string, FormDataEntryValue>[] = [];
  let done = 0;
  const action = (name: keyof LineItemActions) =>
    vi.fn(async (_state: FormState, form: FormData) => {
      sent.push(Object.fromEntries(form));
      return answers[name] ?? { error: null, done: ++done };
    });
  const actions: LineItemActions = { create: action('create'), update: action('update'), change: action('change') };
  return { actions, sent };
}

function renderView({ canWrite = true, items = ITEMS, ...rest }: { canWrite?: boolean; items?: LineItem[] } & Partial<ReturnType<typeof server>> = {}) {
  const fake = { ...server(), ...rest };
  render(<LineItemsView items={items} funds={FUNDS} ministries={MINISTRIES} canWrite={canWrite} actions={fake.actions} />);
  return fake;
}

const row = (name: string) => within(screen.getByRole('listitem', { name }));
const buttons = (name: string) => row(name).queryAllByRole('button').map((button) => button.textContent);
const form = (name: 'Rubro nuevo' | 'Editar rubro') => within(screen.getByRole('form', { name }));
const options = (list: HTMLElement) => within(list).getAllByRole('option').map((option) => option.textContent);
const toast = async (text: string) => expect((await screen.findByRole('status')).textContent).toContain(text);
const openNew = () => fireEvent.click(screen.getByRole('button', { name: 'Crear rubro' }));

describe('Rubros: the catalog (issue 163)', () => {
  it('says what a line item is and, of each, whether it is a payment or a transfer', () => {
    renderView();

    expect(screen.getByRole('heading', { level: 1, name: 'Rubros' })).toBeTruthy();
    expect(screen.getByText('Las líneas del reparto. Un rubro es un pago (un gasto, con su ministerio) o un traslado a un fondo.')).toBeTruthy();
    expect(row('Arriendo').getByText('Pago · Administración')).toBeTruthy();
    expect(row('Niños').getByText('Traslado a Gabinete infantil')).toBeTruthy();
    expect(row('Sonido').getByText('Pago · Alabanza')).toBeTruthy();
    expect(row('Sonido').getByText('Desactivado')).toBeTruthy();
  });

  it('marks the fixed ones, says what each is for and offers only to edit them', () => {
    renderView();

    for (const [name, note] of [
      ['Diezmo de diezmos', 'Fija. Primera línea de cada reparto; la app propone el 10 % de los diezmos.'],
      ['Nómina', 'Fija. Una línea por persona; cargo y nombre en el concepto.'],
      ['Otros gastos', 'Fija. Para lo puntual; el concepto es obligatorio y no pasa a la plantilla.'],
    ]) {
      expect(row(name).getByText('Fijo')).toBeTruthy();
      expect(row(name).getByText(note)).toBeTruthy();
      expect(buttons(name)).toEqual(['Editar']);
    }
  });

  it('offers to deactivate an active one and to reactivate a deactivated one, and to delete them', () => {
    renderView();

    expect(buttons('Arriendo')).toEqual(['Editar', 'Desactivar', 'Borrar']);
    expect(buttons('Sonido')).toEqual(['Editar', 'Reactivar', 'Borrar']);
  });

  it('lets the pastor read it without any form or button', () => {
    renderView({ canWrite: false });

    expect(screen.getByText('Usted ve los rubros en modo de solo lectura.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(row('Arriendo').getByText('Pago · Administración')).toBeTruthy();
  });
});

describe('Rubros: a new one', () => {
  it('is a payment with its default ministry, of Administración unless another is chosen', async () => {
    const { sent } = renderView();
    openNew();
    const fields = form('Rubro nuevo');

    expect(fields.getByRole<HTMLInputElement>('radio', { name: 'Pago' }).checked).toBe(true);
    expect(options(fields.getByLabelText(/^Ministerio por defecto/))).toEqual(['Administración', 'Alabanza']);
    expect(fields.getByText('Se puede cambiar en cada línea del reparto.')).toBeTruthy();
    fireEvent.change(fields.getByLabelText('Nombre'), { target: { value: 'Aseo' } });
    fireEvent.click(fields.getByRole('button', { name: 'Guardar' }));

    await toast('Se creó el rubro «Aseo».');
    expect(sent).toEqual([{ name: 'Aseo', type: 'PAYMENT', ministryId: 'm-admin' }]);
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('as a transfer, asks for the fund among the active ones other than the General', async () => {
    const { sent } = renderView();
    openNew();
    const fields = form('Rubro nuevo');

    fireEvent.click(fields.getByRole('radio', { name: 'Traslado a un fondo' }));
    const destination = fields.getByLabelText(/^Fondo de destino/);
    expect(options(destination)).toEqual(['Elija un fondo', 'Diezmo de diezmos', 'Gabinete infantil']);
    expect(fields.getByText('Solo fondos activos; el General no aparece.')).toBeTruthy();
    expect(fields.queryByLabelText(/^Ministerio por defecto/)).toBeNull();
    fireEvent.change(fields.getByLabelText('Nombre'), { target: { value: 'Mantenimiento' } });
    fireEvent.change(destination, { target: { value: 'f-kids' } });
    fireEvent.click(fields.getByRole('button', { name: 'Guardar' }));

    await toast('Se creó el rubro «Mantenimiento».');
    expect(sent).toEqual([{ name: 'Mantenimiento', type: 'TRANSFER', toFundId: 'f-kids' }]);
  });

  it('keeps what was typed when the server refuses it, and says why', async () => {
    const { actions } = server({ create: { error: 'Ya existe un rubro con el nombre «Arriendo».', done: 0 } });
    renderView({ actions });
    openNew();
    fireEvent.change(form('Rubro nuevo').getByLabelText('Nombre'), { target: { value: 'arriendo' } });
    fireEvent.click(form('Rubro nuevo').getByRole('button', { name: 'Guardar' }));

    expect((await form('Rubro nuevo').findByRole('alert')).textContent).toContain('Ya existe un rubro con el nombre «Arriendo».');
    expect(form('Rubro nuevo').getByLabelText<HTMLInputElement>('Nombre').value).toBe('arriendo');
  });

  it('is left without saving with Cancelar', () => {
    renderView();
    openNew();

    fireEvent.click(form('Rubro nuevo').getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('form')).toBeNull();
  });
});

describe('Rubros: editing one', () => {
  const edit = (name: string) => fireEvent.click(row(name).getByRole('button', { name: 'Editar' }));

  it('opens with what it has and saves the changes', async () => {
    const { sent } = renderView();
    edit('Niños');
    const fields = form('Editar rubro');

    expect(fields.getByLabelText<HTMLInputElement>('Nombre').value).toBe('Niños');
    expect(fields.getByRole<HTMLInputElement>('radio', { name: 'Traslado a un fondo' }).checked).toBe(true);
    expect(fields.getByLabelText<HTMLSelectElement>(/^Fondo de destino/).value).toBe('f-kids');
    fireEvent.change(fields.getByLabelText('Nombre'), { target: { value: 'Infantil' } });
    fireEvent.click(fields.getByRole('button', { name: 'Guardar' }));

    await toast('Se guardó «Infantil».');
    expect(sent).toEqual([{ itemId: 'r-kids', name: 'Infantil', type: 'TRANSFER', toFundId: 'f-kids' }]);
  });

  it('offers the deactivated ministry it already has', () => {
    renderView({ items: [lineItem('r-retreat', 'Retiro', { ministryId: 'm-old' })] });
    edit('Retiro');

    expect(options(form('Editar rubro').getByLabelText(/^Ministerio por defecto/))).toEqual(['Administración', 'Alabanza', 'Eventos']);
  });

  it('does not let the type of a fixed one change', async () => {
    const { sent } = renderView();
    edit('Nómina');
    const fields = form('Editar rubro');

    expect(fields.getByText('Es un rubro fijo: su tipo no cambia.')).toBeTruthy();
    expect(fields.getByRole<HTMLInputElement>('radio', { name: 'Traslado a un fondo' }).disabled).toBe(true);
    fireEvent.change(fields.getByLabelText(/^Ministerio por defecto/), { target: { value: 'm-praise' } });
    fireEvent.click(fields.getByRole('button', { name: 'Guardar' }));

    await toast('Se guardó «Nómina».');
    expect(sent).toEqual([{ itemId: 'r-payroll', name: 'Nómina', ministryId: 'm-praise' }]);
  });

  it('keeps the fund of the Diezmo de diezmos: only its name changes', async () => {
    const { sent } = renderView();
    edit('Diezmo de diezmos');
    const fields = form('Editar rubro');

    expect(fields.getByLabelText<HTMLSelectElement>(/^Fondo de destino/).disabled).toBe(true);
    fireEvent.click(fields.getByRole('button', { name: 'Guardar' }));

    await toast('Se guardó «Diezmo de diezmos».');
    expect(sent).toEqual([{ itemId: 'r-dd', name: 'Diezmo de diezmos' }]);
  });
});

describe('Rubros: deactivating and deleting', () => {
  it('says what was done', async () => {
    const { sent } = renderView();

    fireEvent.click(row('Arriendo').getByRole('button', { name: 'Desactivar' }));

    await toast('Se desactivó «Arriendo».');
    expect(sent).toEqual([{ itemId: 'r-rent', operation: 'deactivate' }]);
  });

  it('shows why the server refused', async () => {
    const { actions } = server({ change: { error: 'El rubro «Arriendo» tiene movimientos: no se puede borrar, solo desactivar.', done: 0 } });
    renderView({ actions });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    fireEvent.click(row('Arriendo').getByRole('button', { name: 'Borrar' }));

    expect((await row('Arriendo').findByRole('alert')).textContent).toContain('tiene movimientos');
  });
});
