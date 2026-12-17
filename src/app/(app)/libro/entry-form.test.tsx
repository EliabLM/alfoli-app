import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntryForm, type AccountOption, type EntryKind } from './entry-form';

vi.mock('./actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const NOTHING = { date: '2026-12-08', concept: '', amount: '', fundId: '', accountId: 'a-ef', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };

const ACCOUNTS = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: 10_000_000n },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true, balance: 25_000_000n },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true, balance: 0n },
  { id: 'a-old', name: 'Cuenta vieja', kind: 'REGULAR' as const, active: false, balance: 0n },
];

const FUNDS_OF_PANEL = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR' as const },
];

function Panel({
  onDone,
  incomeDate,
  save = async () => ({ error: null, done: 1 }),
}: {
  onDone: () => void;
  incomeDate?: string;
  save?: (state: unknown, form: FormData) => Promise<{ error: string | null; done: number }>;
}) {
  const [type, setType] = useState<EntryKind>('INCOME');
  return (
    <EntryForm
      type={type}
      onTypeChange={setType}
      initial={NOTHING}
      incomeDate={incomeDate}
      funds={FUNDS_OF_PANEL}
      accounts={ACCOUNTS}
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
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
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

describe('the class of an income, chosen where the fund is (issue 162)', () => {
  const chips = () => screen.getAllByRole<HTMLInputElement>('radio').filter((input) => input.name !== 'accountId');
  const names = () => chips().map((input) => input.labels?.[0]?.textContent);
  const concept = () => screen.getByLabelText<HTMLInputElement>('Concepto').value;

  function refusingPanel() {
    const sent: Record<string, FormDataEntryValue>[] = [];
    const save = async (_state: unknown, form: FormData) => {
      sent.push(Object.fromEntries(form));
      return { error: `Rechazo ${sent.length}`, done: 0 };
    };
    render(<Panel onDone={vi.fn()} save={save} />);
    const send = async () => {
      const refusal = `Rechazo ${sent.length + 1}`;
      fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '40000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await screen.findByText(refusal);
      return sent.at(-1)!;
    };
    return { send };
  }

  it('offers only Diezmo and Ofrenda for an income, and no fund for an expense, which leaves the General (issue 173)', () => {
    const { container } = render(<Panel onDone={vi.fn()} />);
    expect(names()).toEqual(['Diezmo', 'Ofrenda']);

    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    expect(names()).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Fondo' })).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="fundId"]')?.value).toBe('f-gn');
  });

  it('sends an offering as an income of the fund General of the class offering, without a member unless one is chosen', async () => {
    const { send } = refusingPanel();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));

    expect(concept()).toBe('Ofrenda');
    expect(screen.queryByRole('combobox', { name: 'Miembro que diezma' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Anónimo' })).toBeNull();
    const sent = await send();
    expect(sent).toMatchObject({ fundId: 'f-gn', incomeClass: 'OFFERING', concept: 'Ofrenda', memberId: '' });
    expect(sent).not.toHaveProperty('anonymous');
  });

  it('offers an old expense of a set-aside fund, being corrected, its own fund or the General (issue 173)', () => {
    render(
      <EntryForm
        type="EXPENSE"
        initial={{ ...NOTHING, fundId: 'f-pt', ministryId: 'n1' }}
        funds={FUNDS_OF_PANEL}
        accounts={ACCOUNTS}
        ministries={[{ id: 'n1', name: 'Damas' }]}
        lineItems={[]}
        members={[]}
        actions={{ INCOME: vi.fn(), EXPENSE: vi.fn() }}
        label="Editar"
        layout="page"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />,
    );

    expect(names()).toEqual(['General', 'Protemplo']);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Protemplo' }).checked).toBe(true);
  });

  it('sends a tithe of the class tithe', async () => {
    const { send } = refusingPanel();
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Anónimo' }));
    expect(await send()).toMatchObject({ fundId: 'f-gn', incomeClass: 'TITHE', anonymous: 'on' });
  });

  it('turns an offering into a tithe with the concept of each, and keeps the choice after a refusal', async () => {
    const { send } = refusingPanel();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    expect(concept()).toBe('Diezmo');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Anónimo' }));
    await send();
    expect(chips().filter((input) => input.checked).map((input) => input.labels?.[0]?.textContent)).toEqual(['Diezmo']);
  });

  it('starts an offering saved in the fund General on «Ofrenda»', () => {
    render(
      <EntryForm
        type="INCOME"
        initial={{ ...NOTHING, concept: 'Ofrenda', amount: '5.000', fundId: 'f-gn', incomeClass: 'OFFERING' }}
        funds={FUNDS_OF_PANEL}
        accounts={ACCOUNTS}
        ministries={[]}
        lineItems={[]}
        members={[]}
        actions={{ INCOME: vi.fn(), EXPENSE: vi.fn() }}
        label="Editar"
        layout="page"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Ofrenda' }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Diezmo' }).checked).toBe(false);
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
  const tithes = () => fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));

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
    await waitFor(() => {
      expect(box().checked).toBe(false);
      expect(concept()).toBe('Diezmo');
      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Miembro que diezma' }));
    });
  });
});

describe('the fund and the account of an entry (#147)', () => {
  const FUNDS = [
    { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
    { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR' as const },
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
        accounts={ACCOUNTS}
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

  async function refusedWith(fund: string, account: string) {
    fireEvent.click(radio(fund));
    fireEvent.click(radio(account));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'Ingreso inventado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText(REFUSAL);
  }

  it('stay as chosen after a refused new entry', async () => {
    render(<Form />);
    await refusedWith('Ofrenda', 'Nequi del tesorero Saldo $250.000');
    expect(checked()).toEqual(['f-gn-OFFERING', 'a-nt']);
  });

  it('stay as chosen after a refused correction, not as the entry had them', async () => {
    render(<Form initial={{ ...NOTHING, fundId: 'f-pt', accountId: 'a-ef' }} />);
    expect(screen.getAllByRole<HTMLInputElement>('radio').filter((input) => input.name === 'fundChoice').map((input) => input.labels?.[0]?.textContent)).toEqual([
      'Diezmo',
      'Ofrenda',
      'Protemplo',
    ]);
    await refusedWith('Ofrenda', 'Nequi del pastor Saldo $0');
    expect(checked()).toEqual(['f-gn-OFFERING', 'a-np']);
  });

  it('leave no fund checked after going to the other kind', () => {
    render(<Form />);
    fireEvent.click(radio('Ofrenda'));
    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    expect(checked()).toEqual(['a-ef']);
  });
});

describe('the lists and the boxes of a refused entry (#152)', () => {
  const MINISTRIES = [{ id: 'n1', name: 'Damas' }, { id: 'n2', name: 'Ujieres' }];
  const LINE_ITEMS = [{ id: 'r1', name: 'Aseo' }, { id: 'r2', name: 'Papelería' }];
  const SAVED = { ...NOTHING, concept: 'Escobas', amount: '5.000', fundId: 'f1', ministryId: 'n1', lineItemId: 'r1' };
  const list = (name: RegExp) => screen.getByLabelText<HTMLSelectElement>(name);
  const relatedParty = () => screen.getByRole<HTMLInputElement>('checkbox', { name: /persona vinculada/ });

  function renderForm(type: EntryKind, initial: typeof NOTHING & { anonymous?: boolean; incomeClass?: string }) {
    const sent: Record<string, FormDataEntryValue>[] = [];
    const refuse = async (_state: unknown, form: FormData) => {
      sent.push(Object.fromEntries(form));
      return { error: `Rechazo ${sent.length}`, done: 0 };
    };
    render(
      <EntryForm
        type={type}
        initial={initial}
        funds={[{ id: 'f1', name: 'General', kind: 'GENERAL' }]}
        accounts={ACCOUNTS}
        ministries={MINISTRIES}
        lineItems={LINE_ITEMS}
        members={[]}
        actions={{ INCOME: refuse, EXPENSE: refuse }}
        label="Editar"
        layout="page"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />,
    );
    const save = async (refusal: number) => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await screen.findByText(`Rechazo ${refusal}`);
    };
    return { sent, save };
  }

  it('are sent as chosen when a correction is saved again without touching anything', async () => {
    const { sent, save } = renderForm('EXPENSE', SAVED);
    fireEvent.change(list(/^Ministerio/), { target: { value: 'n2' } });
    fireEvent.change(list(/^Rubro/), { target: { value: 'r2' } });
    fireEvent.click(relatedParty());
    await save(1);
    expect([list(/^Ministerio/).value, list(/^Rubro/).value, relatedParty().checked]).toEqual(['n2', 'r2', true]);

    await save(2);
    expect(sent[1]).toMatchObject({ ministryId: 'n2', lineItemId: 'r2', relatedParty: 'on' });
  });

  it('keep «Anónimo» marked, also when it was chosen in the list of members', async () => {
    const { save } = renderForm('INCOME', { ...NOTHING, amount: '5.000', fundId: 'f1', incomeClass: 'TITHE' });
    fireEvent.click(screen.getByRole('option', { name: /Diezmo anónimo/ }));
    await save(1);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' }).checked).toBe(true);
  });
});

describe('the account of an entry (spec 155, issue 158)', () => {
  const FUNDS = [{ id: 'f1', name: 'General', kind: 'GENERAL' as const }];
  const MINISTRIES = [{ id: 'n1', name: 'Administración' }];
  const WARNING = 'Este gasto deja «Nequi del pastor» en −$60.000. Revise que la plata salió de esa cuenta. Puede registrarlo igual.';
  const accounts = () => within(screen.getByRole('radiogroup', { name: 'Cuenta' })).getAllByRole<HTMLInputElement>('radio');

  function renderForm(type: EntryKind, { initial = NOTHING, accounts: offered = ACCOUNTS as AccountOption[] } = {}) {
    const sent: Record<string, FormDataEntryValue>[] = [];
    const save = async (_state: unknown, form: FormData) => {
      sent.push(Object.fromEntries(form));
      return { error: 'Rechazo', done: 0 };
    };
    render(
      <EntryForm
        type={type}
        initial={initial}
        funds={FUNDS}
        accounts={offered}
        ministries={MINISTRIES}
        lineItems={[]}
        members={[]}
        actions={{ INCOME: save, EXPENSE: save }}
        label="Registrar"
        layout="sheet"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />,
    );
    return sent;
  }

  it('offers the active accounts with their balances, Efectivo proposed', () => {
    renderForm('INCOME');

    expect(accounts().map((input) => [input.labels?.[0]?.textContent, input.checked])).toEqual([
      ['Efectivo Saldo $100.000', true],
      ['Nequi del tesorero Saldo $250.000', false],
      ['Nequi del pastor Saldo $0', false],
    ]);
  });

  it('sends the account chosen', async () => {
    const sent = renderForm('INCOME');
    fireEvent.click(screen.getByRole('radio', { name: /Nequi del pastor/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '40000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await screen.findByText('Rechazo');
    expect(sent[0]).toMatchObject({ accountId: 'a-np', fundId: 'f1', incomeClass: 'OFFERING' });
  });

  it('keeps the own account of an entry being corrected, even if it was deactivated since', () => {
    renderForm('INCOME', { initial: { ...NOTHING, accountId: 'a-old' } });

    expect(screen.getByRole<HTMLInputElement>('radio', { name: /Cuenta vieja \(desactivada\)/ }).checked).toBe(true);
  });

  it('warns before an expense leaves its account below zero, and lets it be saved', async () => {
    const sent = renderForm('EXPENSE');
    fireEvent.click(screen.getByRole('radio', { name: /Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '60000' } });

    expect(screen.getByText(WARNING)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Nequi del tesorero/ }));
    expect(screen.queryByText(WARNING)).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: /Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText(/^Ministerio/), { target: { value: 'n1' } });
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'Compra inventada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Rechazo');
    expect(sent).toHaveLength(1);
  });

  it('never warns about an income', () => {
    renderForm('INCOME');
    fireEvent.click(screen.getByRole('radio', { name: /Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '60000' } });

    expect(screen.queryByText(/Este gasto deja/)).toBeNull();
  });

  it('shows no balance and no warning when the book did not load', () => {
    renderForm('EXPENSE', { accounts: ACCOUNTS.map((account) => ({ ...account, balance: null })) });
    fireEvent.click(screen.getByRole('radio', { name: /Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '60000' } });

    expect(accounts().map((input) => input.labels?.[0]?.textContent)).toEqual(['Efectivo', 'Nequi del tesorero', 'Nequi del pastor']);
    expect(screen.queryByText(/Saldo/)).toBeNull();
    expect(screen.queryByText(/Este gasto deja/)).toBeNull();
  });

  it('becomes a list with more than six active accounts', () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      id: `a-${index}`, name: index === 0 ? 'Efectivo' : `Cuenta ${index}`, kind: index === 0 ? ('CASH' as const) : ('REGULAR' as const), active: true, balance: 0n,
    }));
    renderForm('INCOME', { initial: { ...NOTHING, accountId: 'a-0' }, accounts: many });

    expect(screen.queryByRole('radiogroup', { name: 'Cuenta' })).toBeNull();
    const list = screen.getByLabelText<HTMLSelectElement>('Cuenta');
    expect(list.value).toBe('a-0');
    expect([...list.options].map((option) => option.textContent)).toContain('Cuenta 6 · Saldo $0');
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('el movimiento avisa una vez por guardado, también con los mismos datos', async () => {
    let done = 0;
    const onDone = vi.fn();
    render(<Panel onDone={() => onDone()} save={async () => ({ error: null, done: ++done })} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('checkbox', { name: 'Anónimo' }));
      fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe(''));
      expect(onDone).toHaveBeenCalledTimes(attempt);
    }
  });
});

describe('the member of an offering in the form (issue 360)', () => {
  const picker = () => screen.getByRole<HTMLInputElement>('combobox', { name: '¿De quién? (opcional)' });

  function refusing() {
    const sent: Record<string, FormDataEntryValue>[] = [];
    const save = async (_state: unknown, form: FormData) => {
      sent.push(Object.fromEntries(form));
      return { error: `Rechazo ${sent.length}`, done: 0 };
    };
    render(<Panel onDone={vi.fn()} save={save} />);
    const send = async () => {
      const refusal = `Rechazo ${sent.length + 1}`;
      fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '40000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await screen.findByText(refusal);
      return sent.at(-1)!;
    };
    return { send };
  }

  const choose = () => {
    fireEvent.change(picker(), { target: { value: 'ana' } });
    fireEvent.click(screen.getByRole('option', { name: /Ana Prueba/ }));
  };

  it('shows «¿De quién? (opcional)» with the class Ofrenda, and only then', () => {
    render(<Panel onDone={vi.fn()} />);
    expect(screen.queryByRole('combobox', { name: '¿De quién? (opcional)' })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    expect(picker().value).toBe('');

    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    expect(screen.queryByRole('combobox', { name: '¿De quién? (opcional)' })).toBeNull();
  });

  it('sends the member chosen for an offering, without the anonymous mark', async () => {
    const { send } = refusing();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    choose();

    const sent = await send();

    expect(sent).toMatchObject({ incomeClass: 'OFFERING', memberId: 'm1' });
    expect(sent).not.toHaveProperty('anonymous');
  });

  it('keeps the member when the class changes from Ofrenda to Diezmo and back', async () => {
    const { send } = refusing();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    choose();

    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    expect(screen.getByText('Ana Prueba')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Anónimo' })).toBeTruthy();
    expect(await send()).toMatchObject({ incomeClass: 'TITHE', memberId: 'm1' });

    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    expect(screen.getByText('Ana Prueba')).toBeTruthy();
    expect(await send()).toMatchObject({ incomeClass: 'OFFERING', memberId: 'm1' });
  });

  it('keeps the member when a tithe becomes an offering', async () => {
    const { send } = refusing();
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Miembro que diezma' }), { target: { value: 'ana' } });
    fireEvent.click(screen.getByRole('option', { name: /Ana Prueba/ }));

    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));

    expect(screen.getByText('Ana Prueba')).toBeTruthy();
    expect(await send()).toMatchObject({ incomeClass: 'OFFERING', memberId: 'm1' });
  });

  it('drops the anonymous mark of a tithe that becomes an offering, which is not anonymous', async () => {
    const { send } = refusing();
    fireEvent.click(screen.getByRole('radio', { name: 'Diezmo' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Anónimo' }));

    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));

    const sent = await send();
    expect(sent).toMatchObject({ incomeClass: 'OFFERING', memberId: '' });
    expect(sent).not.toHaveProperty('anonymous');
  });

  it('starts a saved offering with its member, which can be changed or removed', () => {
    render(
      <EntryForm
        type="INCOME"
        initial={{ ...NOTHING, concept: 'Ofrenda', amount: '5.000', fundId: 'f-gn', incomeClass: 'OFFERING', memberId: 'm1' }}
        funds={FUNDS_OF_PANEL}
        accounts={ACCOUNTS}
        ministries={[]}
        lineItems={[]}
        members={[{ id: 'm1', name: 'Ana Prueba', type: 'PERSON', active: true }]}
        actions={{ INCOME: async () => ({ error: null, done: 0 }), EXPENSE: async () => ({ error: null, done: 0 }) }}
        label="Editar"
        layout="page"
        footer={() => <button type="submit">Guardar</button>}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByText('Ana Prueba')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar miembro' }));
    expect(picker().value).toBe('');
  });
});
