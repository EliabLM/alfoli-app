import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createMoneyAccount,
  getAccountCatalog,
  getLedger,
  getReconciliations,
  listAuditLog,
  listFunds,
  openReconciliation,
  recordAccountTransfer,
  recordCountTransfer,
  recordIncome,
  renameMoneyAccount,
  setMoneyAccountActive,
  TreasuryError,
} from './treasury';

// The catalog of accounts (issue 160): create, rename, deactivate and reactivate.

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let offeringsId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const create = (name: string) => createMoneyAccount(db, a.treasurerId, { name });
const income = (accountId: string, amount: string) =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept: 'Ofrenda', amount, fundId: offeringsId, incomeClass: 'OFFERING', accountId });
const catalog = async (userId = a.treasurerId) =>
  (await getAccountCatalog(db, userId)).accounts.map((account) => [account.name, account.active, account.balance]);

describe('creating an account', () => {
  it('adds it after the ones there, empty, and logs it', async () => {
    const created = await create('  Nequi del   pastor ');

    expect(await catalog()).toEqual([
      ['Efectivo', true, 0n],
      ['Nequi del tesorero', true, 0n],
      ['Nequi del pastor', true, 0n],
    ]);
    expect(await auditLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'moneyAccount.created',
        entity: 'MoneyAccount',
        entityId: created.id,
        before: null,
        after: { name: 'Nequi del pastor', active: true },
      },
    ]);
  });

  it('keeps the accounts in the order they were created', async () => {
    for (const name of ['Zeta', 'Banco', 'Alcancía']) await create(name);

    expect((await catalog()).map(([name]) => name)).toEqual(['Efectivo', 'Nequi del tesorero', 'Zeta', 'Banco', 'Alcancía']);
  });

  it('shows in the book, takes movements and transfers, and gets a line of real money and of the count', async () => {
    const { id } = await create('Nequi del pastor');
    await income(a.nequiId, '300.000');
    await recordAccountTransfer(db, a.treasurerId, {
      date: '2026-12-05', concept: '', amount: '100.000', fundId: offeringsId, fromAccountId: a.nequiId, toAccountId: id,
    });
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await recordCountTransfer(db, a.treasurerId, {
      reconciliationId: meeting.id, kind: 'OFFERING', memberId: '', concept: '', amount: '50.000', accountId: id,
    });

    expect((await getLedger(db, a.treasurerId)).byAccount.find((item) => item.accountId === id)?.balance).toBe(15_000_000n);
    expect((await getReconciliations(db, a.treasurerId)).open?.differences.map((line) => line.name)).toContain('Nequi del pastor');
  });

  it.each(['', 'efectivo', 'néqui del TESORERO'])('refuses the name «%s» and logs nothing', async (name) => {
    await expect(create(name)).rejects.toBeInstanceOf(TreasuryError);

    expect(await catalog()).toHaveLength(2);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('lets another church use the same name', async () => {
    await create('Nequi del pastor');

    await createMoneyAccount(db, b.treasurerId, { name: 'Nequi del pastor' });

    expect((await catalog(b.treasurerId)).map(([name]) => name)).toEqual(['Efectivo', 'Nequi del tesorero', 'Nequi del pastor']);
  });
});

describe('renaming an account', () => {
  it('changes the name, keeps its money and logs both names', async () => {
    await income(a.nequiId, '200.000');

    await renameMoneyAccount(db, a.treasurerId, a.nequiId, 'Nequi de la tesorera');

    expect(await catalog()).toContainEqual(['Nequi de la tesorera', true, 20_000_000n]);
    expect((await getLedger(db, a.treasurerId)).rows.map((row) => row.accountName)).toEqual(['Nequi de la tesorera']);
    expect((await auditLog(a.churchId)).at(-1)).toMatchObject({
      action: 'moneyAccount.renamed',
      entityId: a.nequiId,
      before: { name: 'Nequi del tesorero', active: true },
      after: { name: 'Nequi de la tesorera', active: true },
    });
  });

  it('logs nothing when the name stays the same', async () => {
    await renameMoneyAccount(db, a.treasurerId, a.nequiId, 'Nequi del tesorero');

    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not rename Efectivo', async () => {
    await expect(renameMoneyAccount(db, a.treasurerId, a.cashId, 'Caja')).rejects.toThrow('La cuenta Efectivo no se renombra.');
  });
});

describe('deactivating and reactivating an account', () => {
  it('deactivates an account at zero and reactivates it, logging both', async () => {
    const { id } = await create('Nequi del pastor');

    await setMoneyAccountActive(db, a.treasurerId, id, false);
    expect(await catalog()).toContainEqual(['Nequi del pastor', false, 0n]);
    await expect(income(id, '1.000')).rejects.toThrow('desactivada');
    await setMoneyAccountActive(db, a.treasurerId, id, true);

    expect(await catalog()).toContainEqual(['Nequi del pastor', true, 0n]);
    expect((await auditLog(a.churchId)).slice(1).map(({ action, before, after }) => [action, before, after])).toEqual([
      ['moneyAccount.deactivated', { name: 'Nequi del pastor', active: true }, { name: 'Nequi del pastor', active: false }],
      ['moneyAccount.activated', { name: 'Nequi del pastor', active: false }, { name: 'Nequi del pastor', active: true }],
    ]);
  });

  it('says why an account with money is not deactivated, and leaves it as it was', async () => {
    await income(a.nequiId, '640.000');

    await expect(setMoneyAccountActive(db, a.treasurerId, a.nequiId, false)).rejects.toThrow(
      'No se puede desactivar: tiene $640.000. Trasládelo primero a otra cuenta.',
    );

    expect(await catalog()).toContainEqual(['Nequi del tesorero', true, 64_000_000n]);
    expect((await auditLog(a.churchId)).map((log) => log.action)).toEqual(['entry.created']);
  });

  it('never deactivates Efectivo, not even behind the service', async () => {
    await expect(setMoneyAccountActive(db, a.treasurerId, a.cashId, false)).rejects.toThrow('La cuenta Efectivo no se desactiva.');
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query('UPDATE money_accounts SET active = false WHERE id = $1', [a.cashId])),
    ).rejects.toMatchObject({ code: '23514', constraint: 'money_accounts_cash_stays_active' });
  });

  it('never deletes an account with movements', async () => {
    await income(a.nequiId, '1.000');

    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM money_accounts WHERE id = $1', [a.nequiId])),
    ).rejects.toMatchObject({ code: '23503' });
  });
});

describe('the catalog of each church', () => {
  it('gives the treasurer and the pastor the accounts with their balances and the total', async () => {
    await income(a.cashId, '100.000');
    await income(a.nequiId, '250.000');

    const read = await getAccountCatalog(db, a.pastorId);

    expect(read).toEqual(await getAccountCatalog(db, a.treasurerId));
    expect(read.total).toBe(35_000_000n);
    expect(read.accounts[0]).toEqual({ id: a.cashId, name: 'Efectivo', kind: 'CASH', active: true, balance: 10_000_000n });
  });

  it('neither shows nor changes the accounts of another church', async () => {
    const { id } = await create('Solo de la A');

    expect((await catalog(b.treasurerId)).map(([name]) => name)).toEqual(['Efectivo', 'Nequi del tesorero']);
    await expect(renameMoneyAccount(db, b.treasurerId, id, 'Tomada')).rejects.toThrow('La cuenta no existe.');
    await expect(setMoneyAccountActive(db, b.treasurerId, id, false)).rejects.toThrow('La cuenta no existe.');
    expect((await catalog()).at(-1)).toEqual(['Solo de la A', true, 0n]);
  });

  it('reads in the audit log in words', async () => {
    const { id } = await create('Nequi del pastor');
    await setMoneyAccountActive(db, a.treasurerId, id, false);

    const [deactivated] = (await listAuditLog(db, a.treasurerId)).rows;

    expect(deactivated.label.sentence).toBe('desactivó una cuenta');
    expect(deactivated.what).toBe('Nequi del pastor');
    expect(deactivated.changes).toEqual([{ field: 'Estado', before: 'Activa', after: 'Desactivada' }]);
  });
});
