import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger } from './ledger';
import type { Member } from './members';
import { planUnsent, type UnsentIncome, type UnsentItem, type UnsentMember } from './unsent';
import { heldBy, isHeld, planUnsentMember, repointMember, sendable, unsentMembers } from './unsent-member';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const accounts: MoneyAccount[] = [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true }];
const members: Member[] = [{ id: 'm-1', name: 'Familia Prueba Uno', type: 'FAMILY', active: true }];
const base = { deviceAt: new Date('2026-12-20T15:00:00Z'), appVersion: 'test' };

const newMember = (name: string, id = '11111111-1111-4111-8111-111111111111', type = 'PERSON'): UnsentMember => ({
  kind: 'MEMBER',
  submissionId: id,
  ...base,
  input: { name, type },
});

const tithe = (memberId: string, id = '22222222-2222-4222-8222-222222222222'): UnsentIncome => ({
  kind: 'INCOME',
  submissionId: id,
  ...base,
  input: { date: '2026-12-20', concept: '', amount: '120000', fundId: general.id, incomeClass: 'TITHE', accountId: 'a-ef', memberId, anonymous: false },
});

const withEntry = (item: UnsentIncome, catalogMembers: readonly Member[]): UnsentItem => {
  const planned = planUnsent({ funds: [general], accounts, members: catalogMembers }, item);
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return { ...item, entry: planned.entry };
};

describe('a member created without a network', () => {
  it('is planned with the id born in the browser, the clean name and the mark', () => {
    const planned = planUnsentMember(members, newMember('  Ríos   Patiño '));
    expect(planned).toEqual({
      ok: true,
      member: { id: '11111111-1111-4111-8111-111111111111', name: 'Ríos Patiño', type: 'PERSON', active: true, unsent: true },
    });
  });

  it('is refused with the reasons of today: no name, a bad type, a name that only changes in case or accent', () => {
    expect(planUnsentMember(members, newMember('   '))).toMatchObject({ ok: false });
    expect(planUnsentMember(members, newMember('Ana', undefined, 'ROBOT'))).toMatchObject({ ok: false });
    expect(planUnsentMember(members, newMember('FAMILIA prueba úno'))).toEqual({ ok: false, errors: ['Ya hay un miembro con ese nombre.'] });
  });

  it('is offered with the members of the catalog, so the tithe that uses it is planned', () => {
    const item = newMember('Ríos Patiño');
    const stored: UnsentItem = { ...item, member: { id: item.submissionId, name: 'Ríos Patiño', type: 'PERSON', active: true, unsent: true } };
    expect(unsentMembers([stored, withEntry(tithe('m-1'), members)])).toEqual([stored.member]);
    const known = [...members, ...unsentMembers([stored])];
    expect(planUnsent({ funds: [general], accounts, members: known }, tithe(item.submissionId))).toMatchObject({ ok: true });
    expect(planUnsent({ funds: [general], accounts, members }, tithe(item.submissionId))).toEqual({ ok: false, errors: ['El miembro no existe.'] });
  });

  it('gives its name to the row of the tithe in the Libro', () => {
    const item = newMember('Ríos Patiño');
    const stored: UnsentItem = { ...item, member: { id: item.submissionId, name: 'Ríos Patiño', type: 'PERSON', active: true, unsent: true } };
    const entry = withEntry(tithe(item.submissionId), [stored.member!]).entry!;
    const rows = ledger([general], [entry], { accounts, members: unsentMembers([stored]), fundId: general.id }).rows;
    expect(rows[0].memberName).toBe('Ríos Patiño');
  });
});

describe('pointing what is unsent to the member of the server', () => {
  const local = '11111111-1111-4111-8111-111111111111';
  const server = '99999999-9999-4999-8999-999999999999';

  it('changes the member in the form and in the entry of what used the id of the browser, and only there', () => {
    const user = withEntry(tithe(local), [{ ...members[0], id: local }]);
    const other = withEntry(tithe('m-1', '33333333-3333-4333-8333-333333333333'), members);
    const [pointed, untouched] = repointMember([user, other], local, server);
    expect(pointed).toMatchObject({ input: { memberId: server }, entry: { memberId: server } });
    expect(untouched).toEqual(other);
  });

  it('keeps the order and the other fields of every item', () => {
    const user = withEntry(tithe(local), [{ ...members[0], id: local }]);
    const [pointed] = repointMember([user], local, server);
    expect(pointed).toEqual({ ...user, input: { ...user.input, memberId: server }, entry: { ...user.entry, memberId: server } });
    expect(repointMember([user], local, local)).toEqual([user]);
  });
});

describe('what waits for a rejected member', () => {
  const local = '11111111-1111-4111-8111-111111111111';
  const member = (errors?: string[]): UnsentItem => ({
    ...newMember('Ríos Patiño'),
    member: { id: local, name: 'Ríos Patiño', type: 'PERSON', active: true, unsent: true },
    ...(errors && { errors }),
  });
  const user = withEntry(tithe(local), [{ ...members[0], id: local }]);
  const other = withEntry(tithe('m-1', '33333333-3333-4333-8333-333333333333'), members);

  it('sends everything in order while nothing is rejected', () => {
    expect(sendable([member(), user, other]).map(({ submissionId }) => submissionId)).toEqual([local, user.submissionId, other.submissionId]);
  });

  it('holds what uses the rejected member, without rejecting it, and sends the rest', () => {
    const items = [member(['Ya hay un miembro con ese nombre, desactivado.']), user, other];
    expect(sendable(items).map(({ submissionId }) => submissionId)).toEqual([other.submissionId]);
    expect(isHeld(user, items)).toBe(true);
    expect(isHeld(other, items)).toBe(false);
    expect(heldBy(user, items)?.submissionId).toBe(local);
    expect(user.errors).toBeUndefined();
  });

  it('lets them go once the member is no longer rejected', () => {
    expect(isHeld(user, [member(), user])).toBe(false);
    expect(isHeld(user, [user])).toBe(false);
  });
});
