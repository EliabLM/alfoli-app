import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { AccountOption } from '../libro/account-picker';
import { OfflineModeProvider } from './offline-mode';
import { unsentEntriesOf, UnsentProvider, useUnsent } from './unsent';
import { UnsentList } from './unsent-list';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>(), gate: Promise.resolve() as Promise<void> }));

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => {
    await saved.gate;
    return saved.lists.get(owner) ?? [];
  },
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => false,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/sin-enviar',
}));

const OWNER = 'iglesia-1:persona-1';

const funds = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-mi', name: 'Misiones', kind: 'REGULAR' as const },
];
const accounts: AccountOption[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true, balance: null },
  { id: 'a-bc', name: 'Bancolombia de prueba', kind: 'REGULAR', active: true, balance: null },
];
const members: Member[] = [{ id: 'm-1', name: 'Familia Cano Parra', type: 'FAMILY', active: true }];
const ministries = [{ id: 'mi-1', name: 'Música' }];
const lineItems = [{ id: 'r-1', name: 'Sonido' }];

const at = (index: number) => ({
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T15:0${index}:00Z`),
  appVersion: 'build-1',
});

const entryOf = (index: number, amount: bigint) => ({ id: at(index).submissionId, amount }) as unknown as Entry;

const expense = { ...at(1), kind: 'EXPENSE', input: { date: '2026-12-20', concept: 'Cuerdas de guitarra', amount: '30.000', fundId: 'f-gn', accountId: 'a-ef', ministryId: 'mi-1', lineItemId: 'r-1', relatedParty: false }, entry: entryOf(1, 3000000n) } as unknown as StoredUnsent;
const income = { ...at(2), kind: 'INCOME', input: { date: '2026-12-20', concept: '', amount: '46.000', fundId: 'f-gn', incomeClass: 'TITHE', accountId: 'a-ef', memberId: 'm-1' }, entry: entryOf(2, 4600000n) } as unknown as StoredUnsent;
const transfer = { ...at(3), kind: 'ACCOUNT_TRANSFER', input: { date: '2026-12-20', concept: 'Consignación', amount: '20.000', fundId: 'f-gn', fromAccountId: 'a-ef', toAccountId: 'a-bc' }, entry: entryOf(3, 2000000n) } as unknown as StoredUnsent;
const outflow = { ...at(4), kind: 'OUTFLOW', input: { date: '2026-12-20', concept: 'Ayuda a la misión', amount: '15.000', fundId: 'f-mi' }, outflow: { id: at(4).submissionId, amount: '15000' } } as unknown as StoredUnsent;

const online = vi.hoisted(() => ({ value: false }));

function Figures() {
  const { items } = useUnsent();
  return <output aria-label="cifras">{unsentEntriesOf(items).map((entry) => String(entry.amount)).join(',')}</output>;
}

function show(send: (item: Unsent) => Promise<UnsentAnswer> = vi.fn()) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <UnsentList funds={funds} accounts={accounts} members={members} ministries={ministries} lineItems={lineItems} />
        <Figures />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

const sentOk = async (): Promise<UnsentAnswer> => ({ sent: true, entryId: 'e' });

type Send = (item: Unsent, owner?: string) => Promise<UnsentAnswer>;

beforeEach(() => {
  online.value = false;
  saved.gate = Promise.resolve();
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online.value);
  saved.lists = new Map([[OWNER, [expense, income, transfer, outflow]]]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const paragraph = (pattern: RegExp, root: HTMLElement = document.body) =>
  within(root).queryByText((_, element) => element?.tagName === 'P' && pattern.test(element.textContent ?? ''));

const rowOf = (text: string | RegExp) => screen.getByText(text).closest('li')!;

describe('the Sin enviar list without network (issue 439)', () => {
  it('lists what waits in the order it was made, numbered, each with Corregir and Borrar', async () => {
    show();

    expect(await screen.findByText('Por enviar (4)')).toBeTruthy();
    expect(screen.getByText('Del más viejo al más nuevo.')).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Por enviar' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^1Cuerdas de guitarra/),
      expect.stringMatching(/^2Familia Cano Parra/),
      expect.stringMatching(/^3Efectivo → Bancolombia de prueba/),
      expect.stringMatching(/^4Ayuda a la misión/),
    ]);
    for (const row of rows) {
      expect(within(row).getByText('Sin enviar')).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'Corregir' })).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'Borrar' })).toBeTruthy();
    }
    expect(screen.queryByText(/No se pudo enviar/)).toBeNull();
  });

  it('says Nada sin enviar with its explanation when the list is empty', async () => {
    saved.lists = new Map();
    show();

    expect(await screen.findByText('Nada sin enviar')).toBeTruthy();
    expect(paragraph(/Todo lo hecho en este .* ya llegó al libro\./)).toBeTruthy();
    expect(screen.queryByText(/Por enviar/)).toBeNull();
  });

  it('does not say Nada sin enviar before the device has answered what it keeps', async () => {
    let answer!: () => void;
    saved.gate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    show();

    await act(async () => undefined);
    expect(screen.queryByText('Nada sin enviar')).toBeNull();
    expect(screen.queryByText('Por enviar (4)')).toBeNull();

    await act(async () => answer());
    expect(await screen.findByText('Por enviar (4)')).toBeTruthy();
    expect(screen.queryByText('Nada sin enviar')).toBeNull();
  });

  it.each([
    ['an income', /Familia Cano Parra/, '46.000', '50.000', 'INCOME'],
    ['an expense', /Cuerdas de guitarra/, '30.000', '35.000', 'EXPENSE'],
    ['an account transfer', /Efectivo → Bancolombia de prueba/, '20.000', '25.000', 'ACCOUNT_TRANSFER'],
    ['an outflow', /Ayuda a la misión/, '15.000', '18.000', 'OUTFLOW'],
  ] as const)('correcting %s keeps its submission id and place, saves the change on the device and sends it once when the network returns', async (_name, who, before, after, kind) => {
    const send = vi.fn<Send>(sentOk);
    show(send);
    const original = saved.lists.get(OWNER)!.find((candidate) => candidate.kind === kind)!;
    const position = saved.lists.get(OWNER)!.indexOf(original);
    fireEvent.click(within(await waitForRow(who)).getByRole('button', { name: 'Corregir' }));

    const sheet = await screen.findByRole('dialog', { name: 'Corregir el registro' });
    expect(paragraph(/Todavía no se ha enviado: el cambio se guarda en este .* y se envía con lo demás\./, sheet)).toBeTruthy();
    const amount = within(sheet).getByRole('textbox', { name: 'Monto' }) as HTMLInputElement;
    expect(amount.value).toBe(before);
    fireEvent.change(amount, { target: { value: after } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar cambios' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const stored = saved.lists.get(OWNER)!;
    expect(stored.map((candidate) => candidate.submissionId)).toEqual([expense, income, transfer, outflow].map((candidate) => candidate.submissionId));
    expect(stored[position]).toMatchObject({ kind, submissionId: original.submissionId, input: { amount: after } });
    expect(stored[position].errors).toBeUndefined();
    expect(within(rowOf(who)).getByText(new RegExp(after.replace('.', '\\.')))).toBeTruthy();
    expect(send).not.toHaveBeenCalled();

    online.value = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(4));
    const sentOnes = send.mock.calls.map(([sentItem]) => sentItem as StoredUnsent);
    expect(sentOnes.filter((sentItem) => sentItem.submissionId === original.submissionId)).toHaveLength(1);
    expect(sentOnes.find((sentItem) => sentItem.submissionId === original.submissionId)?.input).toMatchObject({ amount: after });
  });

  it('a correction changes the figures that the book and the home add', async () => {
    show();
    await vi.waitFor(() => expect(screen.getByLabelText('cifras').textContent).toBe('3000000,4600000,2000000'));
    fireEvent.click(within(rowOf(/Familia Cano Parra/)).getByRole('button', { name: 'Corregir' }));

    const sheet = await screen.findByRole('dialog', { name: 'Corregir el registro' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Monto' }), { target: { value: '50.000' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar cambios' }));

    await vi.waitFor(() => expect(screen.getByLabelText('cifras').textContent).toBe('3000000,5000000,2000000'));
  });

  it('a correction that breaks a rule shows the reason and changes nothing', async () => {
    show();
    fireEvent.click(within(await waitForRow(/Familia Cano Parra/)).getByRole('button', { name: 'Corregir' }));

    const sheet = await screen.findByRole('dialog', { name: 'Corregir el registro' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Monto' }), { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar cambios' }));

    expect(await within(sheet).findByRole('alert')).toBeTruthy();
    expect(saved.lists.get(OWNER)![1]).toMatchObject({ input: { amount: '46.000' } });
  });

  it.each([
    ['an income', /Familia Cano Parra/, 'INCOME', '3000000,2000000'],
    ['an expense', /Cuerdas de guitarra/, 'EXPENSE', '4600000,2000000'],
    ['an account transfer', /Efectivo → Bancolombia de prueba/, 'ACCOUNT_TRANSFER', '3000000,4600000'],
    ['an outflow', /Ayuda a la misión/, 'OUTFLOW', '3000000,4600000,2000000'],
  ] as const)('deleting %s asks first, takes it off the list and the figures and it is never sent', async (_name, who, kind, figures) => {
    const send = vi.fn<Send>(sentOk);
    show(send);
    fireEvent.click(within(await waitForRow(who)).getByRole('button', { name: 'Borrar' }));

    const sheet = await screen.findByRole('dialog', { name: '¿Borrar este registro?' });
    expect(paragraph(/Todavía no llegó al libro: se borra de este .* y no se envía\./, sheet)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancelar' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saved.lists.get(OWNER)).toHaveLength(4);

    fireEvent.click(within(rowOf(who)).getByRole('button', { name: 'Borrar' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '¿Borrar este registro?' })).getByRole('button', { name: 'Borrar' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(3));
    expect(saved.lists.get(OWNER)!.some((candidate) => candidate.kind === kind)).toBe(false);
    expect(await screen.findByText('Por enviar (3)')).toBeTruthy();
    expect(screen.getByLabelText('cifras').textContent).toBe(figures);

    online.value = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(send.mock.calls.some(([sentItem]) => (sentItem as StoredUnsent).kind === kind)).toBe(false);
  });

  it('deleting the last one leaves the list empty and nothing is sent', async () => {
    saved.lists = new Map([[OWNER, [income]]]);
    const send = vi.fn<Send>(sentOk);
    show(send);
    fireEvent.click(within(await waitForRow(/Familia Cano Parra/)).getByRole('button', { name: 'Borrar' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Borrar' }));

    expect(await screen.findByText('Nada sin enviar')).toBeTruthy();
    expect(saved.lists.get(OWNER)).toEqual([]);
    online.value = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(send).not.toHaveBeenCalled();
  });
});

async function waitForRow(text: string | RegExp) {
  await screen.findByText(text);
  return rowOf(text);
}

describe('the Sin enviar list while it is being sent (issue 439)', () => {
  function sendingByHand() {
    const releases: ((answer: UnsentAnswer) => void)[] = [];
    const send = vi.fn<Send>(() => new Promise<UnsentAnswer>((resolve) => releases.push(resolve)));
    return { send, releases };
  }

  async function startSending(send: Send) {
    show(send);
    await screen.findByText('Por enviar (4)');
    online.value = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await screen.findByText('Enviando en orden');
  }

  it('shows each one as Enviado, Enviando… or En espera and offers no Corregir or Borrar', async () => {
    const { send, releases } = sendingByHand();
    await startSending(send);

    expect(within(rowOf(/Cuerdas de guitarra/)).getByText('Enviando…')).toBeTruthy();
    expect(within(rowOf(/Familia Cano Parra/)).getByText('En espera')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Corregir' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Borrar' })).toBeNull();

    await act(async () => releases[0]({ sent: true, entryId: 'e' }));
    await vi.waitFor(() => expect(within(rowOf(/Cuerdas de guitarra/)).getByText('Enviado')).toBeTruthy());
    expect(within(rowOf(/Familia Cano Parra/)).getByText('Enviando…')).toBeTruthy();
    expect(within(rowOf(/Efectivo → Bancolombia de prueba/)).getByText('En espera')).toBeTruthy();
  });

  it('refuses to correct or delete what is in the batch being sent, and keeps it as it was', async () => {
    const { send, releases } = sendingByHand();
    let work!: ReturnType<typeof useUnsent>;
    function Grab() {
      work = useUnsent();
      return null;
    }
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider send={send}>
          <Grab />
        </UnsentProvider>
      </OfflineModeProvider>,
    );
    await vi.waitFor(() => expect(work.items).toHaveLength(4));
    online.value = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await vi.waitFor(() => expect(work.sending).not.toBeNull());

    const known = { funds: funds.map(({ id, name, kind }) => ({ id, name, kind, active: true, restricted: false })), accounts, members } as unknown as Parameters<typeof work.correct>[1];
    const answer = await work.correct(income.submissionId, known, { ...(income.input as object), amount: '99.000' } as never);
    expect(answer).toEqual({ ok: false, errors: ['Se está enviando: espere a que termine.'] });
    await work.discard(income.submissionId);
    expect(saved.lists.get(OWNER)).toHaveLength(4);
    expect(saved.lists.get(OWNER)![1]).toMatchObject({ input: { amount: '46.000' } });

    for (const release of releases) await act(async () => release({ sent: true, entryId: 'e' }));
  });

  it('lets the buttons come back when the sending ends and something was refused', async () => {
    const { send, releases } = sendingByHand();
    await startSending(send);

    await act(async () => releases[0]({ sent: false, errors: ['La cuenta está desactivada.'] }));
    for (const index of [1, 2, 3]) await vi.waitFor(() => expect(releases[index]).toBeTruthy()).then(() => act(async () => releases[index]({ sent: true, entryId: 'e' })));

    expect(await screen.findByText('No se pudo enviar (1)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Corregir y reenviar' })).toBeTruthy();
    expect(screen.queryByText('Enviando en orden')).toBeNull();
  });
});
