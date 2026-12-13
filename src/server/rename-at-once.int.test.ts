import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { meanwhile } from '@/test/concurrent';
import { createDb, type Db } from './db';
import {
  createFund,
  createLineItem,
  createMember,
  createMinistry,
  createMoneyAccount,
  listFunds,
  listLineItems,
  listMembers,
  listMinistries,
  listMoneyAccounts,
  renameFund,
  renameMinistry,
  renameMoneyAccount,
  setFundActive,
  setFundRestricted,
  setLineItemActive,
  setMemberActive,
  setMinistryActive,
  setMoneyAccountActive,
  updateLineItem,
  updateMember,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

type Item = { id: string; name: string; active: boolean };

type Case = {
  at: string;
  action: string;
  create: () => Promise<{ id: string }>;
  change: (on: Db, id: string) => Promise<unknown>;
  deactivate: (on: Db, id: string) => Promise<unknown>;
  list: () => Promise<Item[]>;
  changed: object;
};

const fund = {
  create: () => createFund(db, a.treasurerId, { name: 'Misiones' }),
  deactivate: (on: Db, id: string) => setFundActive(on, a.treasurerId, id, false),
  list: () => listFunds(db, a.treasurerId),
};

const lineItem = {
  create: () => createLineItem(db, a.treasurerId, { name: 'Arriendo' }),
  deactivate: (on: Db, id: string) => setLineItemActive(on, a.treasurerId, id, false),
  list: () => listLineItems(db, a.treasurerId),
};

const cases: [string, Case][] = [
  [
    'renaming a fund',
    {
      ...fund,
      at: 'fund.update',
      action: 'fund.renamed',
      change: (on, id) => renameFund(on, a.treasurerId, id, 'Obra misionera'),
      changed: { name: 'Obra misionera' },
    },
  ],
  [
    'marking a fund as restricted',
    {
      ...fund,
      at: 'fund.update',
      action: 'fund.restricted',
      change: (on, id) => setFundRestricted(on, a.treasurerId, id, true),
      changed: { restricted: true },
    },
  ],
  [
    'renaming an account',
    {
      at: 'moneyAccount.update',
      action: 'moneyAccount.renamed',
      create: () => createMoneyAccount(db, a.treasurerId, { name: 'Banco' }),
      change: (on, id) => renameMoneyAccount(on, a.treasurerId, id, 'Banco nuevo'),
      deactivate: (on, id) => setMoneyAccountActive(on, a.treasurerId, id, false),
      list: () => listMoneyAccounts(db, a.treasurerId),
      changed: { name: 'Banco nuevo' },
    },
  ],
  [
    'renaming a ministry',
    {
      at: 'ministry.update',
      action: 'ministry.renamed',
      create: () => createMinistry(db, a.treasurerId, { name: 'Alabanza' }),
      change: (on, id) => renameMinistry(on, a.treasurerId, id, 'Adoración'),
      deactivate: (on, id) => setMinistryActive(on, a.treasurerId, id, false),
      list: () => listMinistries(db, a.treasurerId),
      changed: { name: 'Adoración' },
    },
  ],
  [
    'renaming a line item',
    {
      ...lineItem,
      at: 'lineItem.update',
      action: 'lineItem.renamed',
      change: (on, id) => updateLineItem(on, a.treasurerId, id, { name: 'Arriendo del templo' }),
      changed: { name: 'Arriendo del templo' },
    },
  ],
  [
    'renaming a member',
    {
      at: 'member.update',
      action: 'member.updated',
      create: () => createMember(db, a.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' }),
      change: (on, id) => updateMember(on, a.treasurerId, id, { name: 'Familia Paz Prueba', type: 'FAMILY' }),
      deactivate: (on, id) => setMemberActive(on, a.treasurerId, id, false),
      list: () => listMembers(db, a.treasurerId),
      changed: { name: 'Familia Paz Prueba' },
    },
  ],
];

describe.each(cases)('%s while it is being deactivated', (_name, { at, action, create, change, deactivate, list, changed }) => {
  const stored = async (id: string) => (await list()).find((item) => item.id === id);

  it('keeps it deactivated when the deactivation is saved first, and the audit log says so', async () => {
    const { id } = await create();

    const result = await meanwhile(db, at, (on) => change(on, id), () => deactivate(db, id));

    expect(result).toMatchObject({ first: { ok: true }, second: { ok: true } });
    expect(await stored(id)).toMatchObject({ active: false, ...changed });
    const logged = (await auditLog(a.churchId)).find((row) => row.action === action && row.entityId === id)!;
    expect(logged.after).not.toMatchObject({ active: true });
  });

  it('keeps it deactivated when the deactivation was still being saved', async () => {
    const { id } = await create();

    const result = await meanwhile(db, 'auditLog.create', (on) => deactivate(on, id), () => change(db, id));

    expect(result).toMatchObject({ first: { ok: true }, second: { ok: true } });
    expect(await stored(id)).toMatchObject({ active: false, ...changed });
  });
});

describe('the line item of a fund', () => {
  it('stays deactivated with its fund when it is renamed at the same time', async () => {
    const { id } = await fund.create();
    const own = (await listLineItems(db, a.treasurerId)).find((item) => item.toFundId === id)!;

    const result = await meanwhile(
      db,
      'lineItem.update',
      (on) => updateLineItem(on, a.treasurerId, own.id, { name: 'Para misiones', type: 'TRANSFER', toFundId: id }),
      () => fund.deactivate(db, id),
    );

    expect(result).toMatchObject({ first: { ok: true }, second: { ok: true } });
    expect((await listLineItems(db, a.treasurerId)).find((item) => item.id === own.id)).toMatchObject({
      name: 'Para misiones',
      active: false,
    });
  });
});
