import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import type { Entry, IncomeInput } from './ledger';
import type { Member } from './members';
import { correctUnsent, discardUnsent, planUnsent, unsentCounts, type UnsentItem } from './unsent';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del pastor', kind: 'REGULAR', active: false },
  { id: 'a-bc', name: 'Cuenta de ahorros', kind: 'REGULAR', active: true },
];
const members: Member[] = [{ id: 'm-1', name: 'Familia Prueba Uno', type: 'FAMILY', active: true }];
const catalogs = { funds: [general], accounts, members };

type IncomeItem = Extract<UnsentItem, { kind: 'INCOME' }>;

const item = (index: number, extra: Partial<IncomeItem> = {}): IncomeItem => {
  const base = {
    kind: 'INCOME' as const,
    submissionId: `00000000-0000-4000-8000-00000000000${index}`,
    deviceAt: new Date(Date.UTC(2026, 11, 20, 15, index)),
    appVersion: 'build-1',
    input: { date: '2026-12-20', concept: '', amount: '46.000', fundId: 'f-gn', incomeClass: 'TITHE' as const, accountId: 'a-ef', memberId: 'm-1' },
  };
  const planned = planUnsent(catalogs, base);
  if (!planned.ok) throw new Error('fixture');
  return { ...base, entry: planned.entry as Entry, ...extra } as IncomeItem;
};

const REASON = 'La cuenta «Nequi del pastor» está desactivada: reactívela o elija otra.';

describe('what the server refused stays in Sin enviar (issue 442)', () => {
  it('counts what waits and what was refused, and the menu counter is both', () => {
    const items = [item(1), item(2, { errors: [REASON] }), item(3)];

    expect(unsentCounts(items)).toEqual({ waiting: 2, rejected: 1, total: 3 });
    expect(unsentCounts([])).toEqual({ waiting: 0, rejected: 0, total: 0 });
  });

  it('corrects a refused item in its place: same submission id, new entry, and the reason is gone', () => {
    const items = [item(1), item(2, { errors: [REASON], input: { ...(item(2).input as IncomeInput), accountId: 'a-ne' } }), item(3)];

    const corrected = correctUnsent(items, items[1].submissionId, catalogs, { ...items[1].input, accountId: 'a-bc', amount: '50.000' });

    expect(corrected.ok).toBe(true);
    if (!corrected.ok) return;
    expect(corrected.items.map(({ submissionId }) => submissionId)).toEqual(items.map(({ submissionId }) => submissionId));
    expect(corrected.items[1]).toMatchObject({ input: { accountId: 'a-bc', amount: '50.000' }, entry: { id: items[1].submissionId, accountId: 'a-bc', amount: 5_000_000n } });
    expect(corrected.items[1].errors).toBeUndefined();
    expect(corrected.items[0]).toEqual(items[0]);
    expect(corrected.items[2]).toEqual(items[2]);
  });

  it('refuses a correction that still breaks a rule, and changes nothing', () => {
    const items = [item(1, { errors: [REASON] })];

    const corrected = correctUnsent(items, items[0].submissionId, catalogs, { ...items[0].input, accountId: 'a-ne' });

    expect(corrected).toEqual({ ok: false, errors: ['La cuenta «Nequi del pastor» está desactivada: reactívela o elija otra.'] });
  });

  it('discards only the item asked for', () => {
    const items = [item(1), item(2, { errors: [REASON] }), item(3)];

    expect(discardUnsent(items, items[1].submissionId).map(({ submissionId }) => submissionId)).toEqual([items[0].submissionId, items[2].submissionId]);
    expect(discardUnsent(items, 'otro')).toEqual(items);
  });
});
