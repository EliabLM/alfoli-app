import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import type { Unsent, UnsentAnswer, UnsentMember } from '@/domain/unsent';
import { planUnsentMember } from '@/domain/unsent-member';
import type { FormState } from '../form-state';
import type { AccountOption } from '../libro/account-picker';
import { MemberPicker } from '../libro/entry-form';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider, useUnsent } from './unsent';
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
  anyUnsent: async () => [...saved.lists.values()].some((items) => items.length > 0),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/sin-enviar' }));

const actions = vi.hoisted(() => ({
  createMemberAction: vi.fn<(state: FormState, form: FormData) => Promise<FormState>>(),
  loadMembersAction: vi.fn<() => Promise<Member[]>>(),
}));
vi.mock('../miembros/actions', () => actions);
vi.mock('../libro/actions', () => ({}));

const OWNER = 'iglesia-1:persona-1';
const LOCAL = '11111111-1111-4111-8111-111111111111';
const SERVER = '99999999-9999-4999-8999-999999999999';
const TITHE = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const REASON = 'Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.';

const base = { deviceAt: new Date('2026-12-20T15:00:00Z'), appVersion: 'build-1' };
const member = (extra: Partial<StoredUnsent> = {}): StoredUnsent =>
  ({
    kind: 'MEMBER',
    submissionId: LOCAL,
    ...base,
    input: { name: 'Ríos Patiño', type: 'PERSON' },
    member: { id: LOCAL, name: 'Ríos Patiño', type: 'PERSON', active: true, unsent: true },
    ...extra,
  }) as StoredUnsent;
const tithe = (memberId: string, id = TITHE): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: id,
  ...base,
  input: { date: '2026-12-20', concept: '', amount: '120.000', fundId: 'f-gn', incomeClass: 'TITHE', accountId: 'a-ef', memberId, anonymous: false },
  entry: { id, memberId } as Entry,
});

const catalogs = {
  funds: [{ id: 'f-gn', name: 'General', kind: 'GENERAL' as const }],
  accounts: [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true, balance: null }] as AccountOption[],
  members: [{ id: 'm-1', name: 'Familia Cano Parra', type: 'FAMILY', active: true }] as Member[],
};

let last: ReturnType<typeof useUnsent>;

function Probe() {
  last = useUnsent();
  return <p data-testid="items">{last.items.map((item) => `${item.kind}:${item.submissionId.slice(0, 2)}${item.errors ? '!' : ''}`).join(',')}</p>;
}

function provide(send: (item: Unsent, owner: string) => Promise<UnsentAnswer>, children: React.ReactNode = <Probe />, enabled = true) {
  render(
    <OfflineModeProvider enabled={enabled} owner={OWNER} appVersion="build-1">
      <UnsentProvider send={send}>{children}</UnsentProvider>
    </OfflineModeProvider>,
  );
}

const answered = (entryId: string): UnsentAnswer => ({ sent: true, entryId });

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  saved.lists = new Map();
  actions.createMemberAction.mockReset().mockResolvedValue({ error: null, done: 1, savedId: SERVER });
  actions.loadMembersAction.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('sending a member created without connection, before what uses it (issue 440)', () => {
  it('sends the member first and then the tithe, with the id of the member of the server when it was another one', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL)]]]);
    const send = vi.fn(async (item: Unsent): Promise<UnsentAnswer> => answered(item.kind === 'MEMBER' ? SERVER : 'e-1'));

    provide(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls.map(([item]) => item.kind)).toEqual(['MEMBER', 'INCOME']);
    expect(send.mock.calls[1][0]).toMatchObject({ submissionId: TITHE, input: { memberId: SERVER } });
    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toEqual([]));
  });

  it('sends the tithe with the same id when the member was created with the id of the browser', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL)]]]);
    const send = vi.fn(async (item: Unsent): Promise<UnsentAnswer> => answered(item.submissionId));

    provide(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls[1][0]).toMatchObject({ input: { memberId: LOCAL } });
  });

  it('points to the member of the server what was left Sin enviar after the member, and not what used another member', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL), tithe('m-1', OTHER)]]]);
    const send = vi.fn(async (item: Unsent): Promise<UnsentAnswer> => answered(item.kind === 'MEMBER' ? SERVER : item.submissionId));

    provide(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(send.mock.calls.map(([item]) => ('memberId' in item.input ? item.input.memberId : item.kind))).toEqual(['MEMBER', SERVER, 'm-1']);
  });

  it('keeps pointed to the member of the server what stays on the device when the send stops', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL)]]]);
    const send = vi.fn(async (item: Unsent): Promise<UnsentAnswer> => {
      if (item.kind === 'MEMBER') return answered(SERVER);
      throw new Error('sin señal');
    });

    provide(send);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toMatchObject([{ kind: 'INCOME', input: { memberId: SERVER }, entry: { memberId: SERVER } }]));
  });

  it('holds what uses a rejected member without rejecting it, and still sends the rest', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL), tithe('m-1', OTHER)]]]);
    const send = vi.fn(async (item: Unsent): Promise<UnsentAnswer> => (item.kind === 'MEMBER' ? { sent: false, errors: [REASON] } : answered('e-1')));

    provide(send);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)?.map((item) => item.submissionId)).toEqual([LOCAL, TITHE]));
    expect(send.mock.calls.map(([item]) => item.submissionId)).toEqual([LOCAL, OTHER]);
    expect(saved.lists.get(OWNER)).toMatchObject([{ errors: [REASON] }, { kind: 'INCOME' }]);
    expect(saved.lists.get(OWNER)?.[1].errors).toBeUndefined();
    await act(async () => undefined);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('lets go of what was held once the rejected member is discarded', async () => {
    saved.lists = new Map([[OWNER, [member({ errors: [REASON] }), tithe(LOCAL)]]]);
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: false, errors: ['El miembro no existe.'] }));
    provide(send);
    await vi.waitFor(() => expect(screen.getByTestId('items').textContent).toBe('MEMBER:11!,INCOME:22'));
    await act(async () => undefined);
    expect(send).not.toHaveBeenCalled();

    await act(async () => last.discard(LOCAL));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ submissionId: TITHE }), OWNER);
  });

  it('keeps a member planned in the list, after what was already there', async () => {
    saved.lists = new Map([[OWNER, [tithe('m-1', OTHER)]]]);
    const send = vi.fn(() => new Promise<UnsentAnswer>(() => undefined));
    const item: UnsentMember = { kind: 'MEMBER', submissionId: LOCAL, ...base, input: { name: 'Ríos Patiño', type: 'PERSON' } };
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    provide(send);
    await vi.waitFor(() => expect(screen.getByTestId('items').textContent).toBe('INCOME:33'));
    const planned = planUnsentMember([], item);
    if (!planned.ok) throw new Error('not planned');

    await act(async () => last.recordMember(item, planned.member));

    expect(saved.lists.get(OWNER)?.map(({ kind }) => kind)).toEqual(['INCOME', 'MEMBER']);
    expect(saved.lists.get(OWNER)?.[1]).toMatchObject({ member: { id: LOCAL, name: 'Ríos Patiño', unsent: true } });
  });

  it('does not correct a member: it is discarded and created again', async () => {
    saved.lists = new Map([[OWNER, [member({ errors: [REASON] })]]]);
    provide(vi.fn());
    await vi.waitFor(() => expect(screen.getByTestId('items').textContent).toBe('MEMBER:11!'));

    const answer = await act(async () => last.correct(LOCAL, { funds: [], accounts: [], members: [] }, { name: 'Otro', type: 'PERSON' }));

    expect(answer).toEqual({ ok: false, errors: ['Un miembro nuevo no se corrige: descártelo y créelo de nuevo.'] });
    expect(saved.lists.get(OWNER)).toEqual([member({ errors: [REASON] })]);
  });
});

function Picker({ initial = [] as Member[] }) {
  const [chosen, setChosen] = useState<Member | null>(null);
  return (
    <form>
      <MemberPicker members={initial} member={chosen} anonymous={false} onAnonymous={vi.fn()} onPick={setChosen} />
    </form>
  );
}

const open = async (typed: string) => {
  const search = screen.getByRole<HTMLInputElement>('combobox', { name: 'Miembro que diezma' });
  fireEvent.change(search, { target: { value: typed } });
  fireEvent.keyDown(search, { key: 'Enter' });
  return screen.findByRole('dialog', { name: 'Nuevo miembro' });
};

const create = async (typed: string) => {
  const dialog = await open(typed);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Crear miembro' }));
};

describe('creating a member in the search of the tithe without connection (issue 440)', () => {
  it('keeps it Sin enviar, picks it with its mark and never asks the server', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    provide(vi.fn(), <Picker />);

    await create('Ríos Patiño');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar miembro' })).toBeTruthy());
    expect(actions.createMemberAction).not.toHaveBeenCalled();
    expect(screen.getByText('Ríos Patiño')).toBeTruthy();
    expect(screen.getByText('Sin enviar')).toBeTruthy();
    const [kept] = saved.lists.get(OWNER) ?? [];
    expect(kept).toMatchObject({ kind: 'MEMBER', input: { name: 'Ríos Patiño', type: 'PERSON' }, member: { name: 'Ríos Patiño', unsent: true } });
    expect(document.querySelector<HTMLInputElement>('input[name="memberId"]')?.value).toBe(kept.submissionId);
  });

  it('offers it, with its mark, to the next tithe', async () => {
    saved.lists = new Map([[OWNER, [member()]]]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    provide(vi.fn(), <Picker />);

    const search = await screen.findByRole('combobox', { name: 'Miembro que diezma' });
    await vi.waitFor(() => fireEvent.change(search, { target: { value: 'rios' } }));

    const option = await screen.findByRole('option', { name: /Ríos Patiño/ });
    expect(within(option).getByText('Sin enviar')).toBeTruthy();
    expect(screen.queryByRole('option', { name: /^Crear / })).toBeNull();
  });

  it('is not created twice by a name that only changes in case or accents: the one that waits is offered', async () => {
    saved.lists = new Map([[OWNER, [member()]]]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    provide(vi.fn(), <Picker />);
    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));

    const search = await screen.findByRole('combobox', { name: 'Miembro que diezma' });
    await vi.waitFor(() => fireEvent.change(search, { target: { value: 'RIOS PATINO' } }));

    expect(await screen.findByRole('option', { name: /Ríos Patiño/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /^Crear / })).toBeNull();
  });

  it('keeps it Sin enviar too when the server does not answer, with the flag on', async () => {
    actions.createMemberAction.mockRejectedValue(new Error('sin señal'));
    provide(vi.fn(() => new Promise<UnsentAnswer>(() => undefined)), <Picker />);

    await create('Ríos Patiño');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar miembro' })).toBeTruthy());
    expect(saved.lists.get(OWNER)).toMatchObject([{ kind: 'MEMBER', input: { name: 'Ríos Patiño' } }]);
  });

  it('keeps asking the server with the flag off: nothing changes', async () => {
    actions.createMemberAction.mockRejectedValue(new Error('sin señal'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    provide(vi.fn(), <Picker />, false);

    await create('Ríos Patiño');

    expect(await screen.findByText('No se creó el miembro. Revise la conexión e intente de nuevo.')).toBeTruthy();
    expect(saved.lists.get(OWNER)).toBeUndefined();
  });

  it('creates it on the server as today when there is a network', async () => {
    provide(vi.fn(), <Picker />);

    await create('Ríos Patiño');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar miembro' })).toBeTruthy());
    expect(actions.createMemberAction).toHaveBeenCalledTimes(1);
    expect(saved.lists.get(OWNER)).toBeUndefined();
    expect(screen.queryByText('Sin enviar')).toBeNull();
  });
});

describe('the Sin enviar screen with a member (issue 440)', () => {
  const show = () =>
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider>
          <UnsentList {...catalogs} />
        </UnsentProvider>
      </OfflineModeProvider>,
    );

  it('shows the new member by name, with its tithe naming it, in the order they will go, and offers to delete it but not to correct it', async () => {
    saved.lists = new Map([[OWNER, [member(), tithe(LOCAL)]]]);
    show();

    expect(await screen.findByText('Por enviar (2)')).toBeTruthy();
    expect(screen.getByText('Miembro nuevo · Persona')).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('b')?.textContent)).toEqual(['Ríos Patiño', 'Ríos Patiño']);
    expect(within(rows[0]).queryByRole('button', { name: 'Corregir' })).toBeNull();
    expect(within(rows[0]).getByRole('button', { name: 'Borrar' })).toBeTruthy();
    expect(within(rows[1]).getByRole('button', { name: 'Corregir' })).toBeTruthy();
  });

  it('says what waits for a rejected member, and offers only to discard that member', async () => {
    saved.lists = new Map([[OWNER, [member({ errors: [REASON] }), tithe(LOCAL)]]]);
    show();

    expect(await screen.findByText('No se pudo enviar (1)')).toBeTruthy();
    expect(screen.getByText(REASON)).toBeTruthy();
    expect(screen.getByText('Por enviar (1)')).toBeTruthy();
    expect(screen.getByText('Espera a que se resuelva el miembro «Ríos Patiño».')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Corregir y reenviar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeTruthy();
  });
});
