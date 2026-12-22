import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const CLOSED = 'La conciliación ya está cerrada: no se reabre.';
const RECONCILIATION = '11111111-1111-4111-8111-111111111111';
const COPY_AT = new Date('2026-12-20T14:00:00Z');

const accounts: AccountOption[] = [{ id: 'a-bc', name: 'Bancolombia de prueba', kind: 'REGULAR', active: true, balance: null }];

const part = (index: number, input: object, errors?: string[]): StoredUnsent => ({
  kind: 'MEETING',
  submissionId: `00000000-0000-4000-9000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T15:0${index}:00Z`),
  appVersion: 'build-1',
  input: { reconciliationId: RECONCILIATION, copyAt: COPY_AT, ...input },
  ...(errors ? { errors } : {}),
}) as StoredUnsent;

const opened = part(1, { part: 'OPEN', title: 'Quincena inventada' });
const counted = part(2, { part: 'COUNTED_CASH', amount: '2.158.000' }, [CLOSED]);
const real = part(3, { part: 'REAL_MONEY', accountId: 'a-bc', amount: '410.000', note: '' });
const attendees = part(4, { part: 'ATTENDEES', attendeeIds: ['u-1', 'u-2'] });
const distribution = part(5, {
  part: 'DISTRIBUTION',
  lines: [
    { id: '33333333-3333-4333-8333-333333333331', lineItemId: 'r-1', concept: '', ministryId: null, parts: [{ accountId: 'a-bc', amount: '300.000' }] },
    { id: '33333333-3333-4333-8333-333333333332', lineItemId: 'r-2', concept: '', ministryId: null, parts: [{ accountId: 'a-bc', amount: '38.000' }, { accountId: 'a-xx', amount: '' }] },
  ],
});

function show(send: (item: Unsent) => Promise<UnsentAnswer> = vi.fn()) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <UnsentList funds={[]} accounts={accounts} members={[]} ministries={[]} lineItems={[]} />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  saved.lists = new Map([[OWNER, [opened, counted, real, attendees]]]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the Sin enviar screen with the parts of the reconciliation (issue 443)', () => {
  it('says what each part is, how much and when, as a change of the Conciliación', async () => {
    show();

    expect(await screen.findByText('Abrir la conciliación')).toBeTruthy();
    expect(screen.getByText(/Conciliación · Quincena inventada · registrado a las 10:01 a\. m\./)).toBeTruthy();
    expect(screen.getByText('Efectivo contado')).toBeTruthy();
    expect(screen.getByText('$2.158.000')).toBeTruthy();
    expect(screen.getByText('Plata real · Bancolombia de prueba')).toBeTruthy();
    expect(screen.getByText('$410.000')).toBeTruthy();
    expect(screen.getByText('Presentes')).toBeTruthy();
    expect(screen.getByText(/Conciliación · 2 presentes · registrado a las 10:04 a\. m\./)).toBeTruthy();
  });

  it('a refused part is corrected on the Conciliación and can be discarded', async () => {
    show();

    const refused = within(await screen.findByRole('region', { name: 'No se pudo enviar' }));
    expect(refused.getByText(CLOSED)).toBeTruthy();
    expect(refused.queryByRole('button', { name: 'Corregir y reenviar' })).toBeNull();
    expect(refused.getByRole('link', { name: 'Ir a la Conciliación' }).getAttribute('href')).toBe('/conciliacion');

    fireEvent.click(refused.getByRole('button', { name: 'Descartar' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Descartar' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)?.map((item) => item.submissionId)).toEqual([opened, real, attendees].map((item) => item.submissionId)));
  });

  it('says the whole distribution is one change: how many lines and how much it distributes', async () => {
    saved.lists = new Map([[OWNER, [distribution]]]);
    show();

    expect(await screen.findByText('Reparto')).toBeTruthy();
    expect(screen.getByText(/Conciliación · 2 líneas, \$338\.000 · registrado a las 10:05 a\. m\./)).toBeTruthy();
  });
});
