import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryEditForm } from './[id]/editar/entry-edit-form';
import { deleteEntryAction, editEntryAction } from './actions';

const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useRouter: () => ({ push }) }));
vi.mock('./actions', () => ({ editEntryAction: vi.fn(), deleteEntryAction: vi.fn() }));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const tithe = {
  date: '2026-12-15',
  concept: 'Diezmo anónimo',
  amount: '50.000',
  fundId: 'f1',
  incomeClass: 'TITHE',
  accountId: 'a-ef',
  memberId: '',
  ministryId: '',
  lineItemId: '',
  relatedParty: false,
};
const NOTICE = 'Corrigiendo un diezmo anónimo pendiente';

const open = (initial: typeof tithe & { anonymous?: boolean }, returnTo = '/libro', type: 'INCOME' | 'ACCOUNT_TRANSFER' = 'INCOME') =>
  render(
    <EntryEditForm
      entryId="e1"
      returnTo={returnTo}
      type={type}
      initial={initial}
      funds={[{ id: 'f1', name: 'General', kind: 'GENERAL' }]}
      accounts={[{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true, balance: 0n }]}
      ministries={[]}
      lineItems={[]}
      members={[{ id: 'm1', name: 'Ana Prueba', type: 'PERSON', active: true }]}
    />,
  );

describe('editing a pending anonymous tithe', () => {
  it('starts marked, says what is being corrected and shows the search when unmarked', () => {
    open({ ...tithe, anonymous: true });
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' });
    expect(box.checked).toBe(true);
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Miembro que diezma' })).toBeNull();

    fireEvent.click(box);

    expect(screen.getByRole('combobox', { name: 'Miembro que diezma' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
  });

  it('says nothing of it on a tithe with its member', () => {
    open({ ...tithe, concept: 'Diezmo', memberId: 'm1' });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe('corregir un movimiento sin conexión (issue 281)', () => {
  it('dice que no se guardó y conserva lo escrito', async () => {
    vi.mocked(editEntryAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open({ ...tithe, anonymous: true });
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '60000' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect((await screen.findByText(/No se guardó/)).textContent).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe('60.000');
  });
});

describe('borrar un movimiento sin conexión (issue 281)', () => {
  it('dice en el diálogo que no se borró', async () => {
    vi.mocked(deleteEntryAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open({ ...tithe, anonymous: true });
    fireEvent.click(screen.getByRole('button', { name: 'Borrar movimiento' }));
    const dialog = within(screen.getByRole('alertdialog', { name: 'Borrar movimiento' }));

    fireEvent.click(dialog.getByRole('button', { name: 'Borrar' }));

    expect((await dialog.findByRole('alert')).textContent).toBe('No se borró. Revise la conexión e intente de nuevo.');
  });
});

describe('volver a la tabla filtrada (issue 319)', () => {
  it.each([
    ['/libro?tipo=ofrenda', 'Volver al libro'],
    ['/fondos/f-pt?sentido=sale', 'Volver al fondo'],
    ['/conciliacion', 'Volver a la conciliación'],
  ])('%s se llama «%s»', (returnTo, label) => {
    open(tithe, returnTo, 'ACCOUNT_TRANSFER');

    expect(screen.getByRole('button', { name: label })).toBeTruthy();
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('borrar un movimiento vuelve a la tabla una vez por borrado', async () => {
    let done = 0;
    vi.mocked(deleteEntryAction).mockReset().mockImplementation(async () => ({ error: null, done: ++done }));
    push.mockReset();
    open({ ...tithe, anonymous: true });
    fireEvent.click(screen.getByRole('button', { name: 'Borrar movimiento' }));
    const dialog = within(screen.getByRole('alertdialog', { name: 'Borrar movimiento' }));

    for (const attempt of [1, 2]) {
      fireEvent.click(dialog.getByRole('button', { name: 'Borrar' }));
      await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(attempt));
      await vi.waitFor(() => expect(dialog.getByRole('button', { name: 'Borrar' })).toHaveProperty('disabled', false));
      expect(push).toHaveBeenCalledTimes(attempt);
    }
  });
});
