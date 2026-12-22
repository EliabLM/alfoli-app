import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '@/domain/members';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { AccountOption } from '../libro/account-picker';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider } from './unsent';
import { UnsentList } from './unsent-list';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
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
const REASON = 'El servidor no lo aceptó: revise los datos.';

const funds = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-mi', name: 'Misiones', kind: 'REGULAR' as const },
];
const accounts: AccountOption[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true, balance: null },
  { id: 'a-bc', name: 'Bancolombia de prueba', kind: 'REGULAR', active: true, balance: null },
];
const members: Member[] = [];
const ministries = [{ id: 'mi-1', name: 'Música' }];
const lineItems = [{ id: 'r-1', name: 'Sonido' }];

const at = (index: number) => ({
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T15:0${index}:00Z`),
  appVersion: 'build-1',
  errors: [REASON],
});

const expense = { ...at(1), kind: 'EXPENSE', input: { date: '2026-12-20', concept: 'Cuerdas de guitarra', amount: '30.000', fundId: 'f-gn', accountId: 'a-ef', ministryId: 'mi-1', lineItemId: 'r-1', relatedParty: false } } as unknown as StoredUnsent;
const transfer = { ...at(2), kind: 'ACCOUNT_TRANSFER', input: { date: '2026-12-20', concept: 'Consignación', amount: '20.000', fundId: 'f-gn', fromAccountId: 'a-ef', toAccountId: 'a-bc' } } as unknown as StoredUnsent;
const outflow = { ...at(3), kind: 'OUTFLOW', input: { date: '2026-12-20', concept: 'Ayuda a la misión', amount: '15.000', fundId: 'f-mi' } } as unknown as StoredUnsent;

function show(send: (item: Unsent) => Promise<UnsentAnswer> = vi.fn()) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <UnsentList funds={funds} accounts={accounts} members={members} ministries={ministries} lineItems={lineItems} />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  saved.lists = new Map([[OWNER, [expense, transfer, outflow]]]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the Sin enviar screen with refused expenses, account transfers and outflows (issue 438)', () => {
  it('shows each kind with what it is, how much and where, without passing it off as an income', async () => {
    show();

    expect(await screen.findByText('No se pudo enviar (3)')).toBeTruthy();
    expect(screen.getByText('Cuerdas de guitarra')).toBeTruthy();
    expect(screen.getByText('−$30.000')).toBeTruthy();
    expect(screen.getByText(/Gasto · Sonido · Efectivo · registrado a las 10:01 a\. m\./)).toBeTruthy();
    expect(screen.getByText('Efectivo → Bancolombia de prueba')).toBeTruthy();
    expect(screen.getByText('$20.000')).toBeTruthy();
    expect(screen.getByText(/Traslado entre cuentas · registrado a las 10:02 a\. m\./)).toBeTruthy();
    expect(screen.getByText('Ayuda a la misión')).toBeTruthy();
    expect(screen.getByText('−$15.000')).toBeTruthy();
    expect(screen.getByText(/Salida · Misiones · registrado a las 10:03 a\. m\./)).toBeTruthy();
    expect(screen.getAllByText(REASON)).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Corregir y reenviar' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Descartar' })).toHaveLength(3);
  });

  it('discarding a refused expense asks first and removes only that one from the device', async () => {
    show();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Descartar' }))[0]);

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText(/Cuerdas de guitarra/)).toBeTruthy();
    expect(within(sheet).getByText(/−\$30\.000/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Descartar' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)?.map((item) => item.kind)).toEqual(['ACCOUNT_TRANSFER', 'OUTFLOW']));
  });

  it('discarding a refused outflow leaves the other two', async () => {
    show();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Descartar' }))[2]);

    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Descartar' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)?.map((item) => item.kind)).toEqual(['EXPENSE', 'ACCOUNT_TRANSFER']));
  });

  it('correcting an expense opens its form filled in and sends it again once with the same submission id', async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: 'e' }));
    show(send);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Corregir y reenviar' }))[0]);

    const sheet = await screen.findByRole('dialog');
    expect((within(sheet).getByRole('textbox', { name: 'Monto' }) as HTMLInputElement).value).toBe('30.000');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reenviar' }));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'EXPENSE', submissionId: expense.submissionId, input: expect.objectContaining({ concept: 'Cuerdas de guitarra', ministryId: 'mi-1', lineItemId: 'r-1', accountId: 'a-ef' }) }),
      OWNER,
    );
    await vi.waitFor(() => expect(saved.lists.get(OWNER)?.map((item) => item.kind)).toEqual(['ACCOUNT_TRANSFER', 'OUTFLOW']));
  });

  it('correcting an account transfer shows both accounts and sends it again with the same submission id', async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: 'e' }));
    show(send);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Corregir y reenviar' }))[1]);

    const sheet = await screen.findByRole('dialog');
    expect((within(sheet).getByRole('textbox', { name: 'Monto' }) as HTMLInputElement).value).toBe('20.000');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reenviar' }));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'ACCOUNT_TRANSFER', submissionId: transfer.submissionId, input: expect.objectContaining({ fromAccountId: 'a-ef', toAccountId: 'a-bc', amount: '20.000' }) }),
      OWNER,
    );
  });

  it('correcting an outflow changes its amount and sends it again with the same submission id', async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: 'e' }));
    show(send);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Corregir y reenviar' }))[2]);

    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Monto' }), { target: { value: '12.000' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reenviar' }));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'OUTFLOW', submissionId: outflow.submissionId, input: expect.objectContaining({ fundId: 'f-mi', amount: '12.000', concept: 'Ayuda a la misión' }) }),
      OWNER,
    );
  });

  it('a corrected outflow that still breaks a rule shows the reason in the form and keeps the item', async () => {
    const send = vi.fn();
    show(send);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Corregir y reenviar' }))[2]);

    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Monto' }), { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reenviar' }));

    expect((await within(sheet).findByRole('alert')).textContent).not.toBe('');
    expect(send).not.toHaveBeenCalled();
    expect(saved.lists.get(OWNER)).toHaveLength(3);
  });
});
