import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  editEntry,
  getLedger,
  listFunds,
  listMinistries,
  listMoneyAccounts,
  NotAllowedError,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordFundTransfer,
  recordIncome,
  reverseEntry,
} from './treasury';

// The book goes by account (spec 155, issue 158): balances, the filter, the
// forms and the transfer between accounts work with any number of accounts.
// Here a church has three: Efectivo, «Nequi del tesorero» and «Nequi del pastor».

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let pastorNequi: string;
let fund: (kind: string) => string;
let ministryId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  pastorNequi = await addAccount(a, 'Nequi del pastor');
  const funds = await listFunds(db, a.treasurerId);
  fund = (kind) => funds.find((candidate) => candidate.kind === kind)!.id;
  ministryId = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (accountId: string, amount: string, concept = 'Ofrenda') =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept, amount, fundId: fund('OFFERINGS'), accountId });

const expense = (accountId: string, amount: string, concept = 'Gasto') =>
  recordExpense(db, a.treasurerId, {
    date: '2026-12-05', concept, amount, fundId: fund('OFFERINGS'), accountId, ministryId, lineItemId: '', relatedParty: false,
  });

const transfer = (fromAccountId: string, toAccountId: string, amount: string, userId = a.treasurerId) =>
  recordAccountTransfer(db, userId, {
    date: '2026-12-06', concept: '', amount, fundId: fund('OFFERINGS'), fromAccountId, toAccountId,
  });

const balances = async (userId = a.treasurerId) => (await getLedger(db, userId)).byAccount.map((item) => [item.name, item.balance]);

/** The account and channel of an entry as the database keeps them. */
const stored = (entryId: string) =>
  asApp({ churchId: a.churchId }, async (client) =>
    (await client.query(
      `SELECT a.name AS account, e.channel::text, d.name AS "toAccount", e.to_channel::text AS "toChannel"
       FROM entries e JOIN money_accounts a ON a.id = e.account_id LEFT JOIN money_accounts d ON d.id = e.to_account_id
       WHERE e.id = $1`,
      [entryId],
    )).rows[0],
  );

describe('the balances of the book by account', () => {
  it('shows the balance of each active account, the third one too, and they add up to the book', async () => {
    await income(a.cashId, '100.000');
    await income(a.nequiId, '250.000');
    await income(pastorNequi, '40.000');
    await expense(a.cashId, '30.000');

    const book = await getLedger(db, a.treasurerId);
    expect(book.byAccount).toEqual([
      { accountId: a.cashId, name: 'Efectivo', active: true, balance: 7_000_000n },
      { accountId: a.nequiId, name: 'Nequi del tesorero', active: true, balance: 25_000_000n },
      { accountId: pastorNequi, name: 'Nequi del pastor', active: true, balance: 4_000_000n },
    ]);
    expect(book.byAccount.reduce((sum, item) => sum + item.balance, 0n)).toBe(book.total);
    expect(book.rows.map((row) => row.accountName)).toEqual(['Efectivo', 'Nequi del tesorero', 'Nequi del pastor', 'Efectivo']);
  });

  it('gives the screen every account of the church, for the filter, and none of another church', async () => {
    await addAccount(a, 'Cuenta vieja', false);

    const book = await getLedger(db, a.treasurerId);
    expect(book.accounts.map((account) => [account.name, account.active])).toEqual([
      ['Efectivo', true],
      ['Nequi del tesorero', true],
      ['Nequi del pastor', true],
      ['Cuenta vieja', false],
    ]);
    expect((await getLedger(db, b.treasurerId)).accounts.map((account) => account.id)).toEqual([b.cashId, b.nequiId]);
  });

  it('lists the accounts below zero, so the book shows them in red', async () => {
    await income(a.cashId, '10.000');
    await expense(pastorNequi, '60.000');

    expect((await getLedger(db, a.treasurerId)).overdrawnAccounts).toEqual([pastorNequi]);
  });

  it('shows the pastor the same balances by account, read only', async () => {
    await income(pastorNequi, '40.000');

    expect(await balances(a.pastorId)).toEqual(await balances(a.treasurerId));
    await expect(transfer(pastorNequi, a.nequiId, '1.000', a.pastorId)).rejects.toBeInstanceOf(NotAllowedError);
  });
});

describe('the accounts the forms offer', () => {
  it('lists the accounts of the church with their balances, Efectivo first', async () => {
    await income(pastorNequi, '40.000');
    await addAccount(a, 'Cuenta vieja', false);

    expect((await listMoneyAccounts(db, a.treasurerId)).map(({ name, kind, active, balance }) => [name, kind, active, balance])).toEqual([
      ['Efectivo', 'CASH', true, 0n],
      ['Nequi del tesorero', 'REGULAR', true, 0n],
      ['Nequi del pastor', 'REGULAR', true, 4_000_000n],
      ['Cuenta vieja', 'REGULAR', false, 0n],
    ]);
    expect((await listMoneyAccounts(db, b.treasurerId)).map((account) => account.id)).toEqual([b.cashId, b.nequiId]);
  });

  it('leaves out the entry being edited from the balances, so its form warns as if it were new', async () => {
    const spent = await expense(pastorNequi, '25.000');

    const without = await listMoneyAccounts(db, a.treasurerId, { withoutEntryId: spent.id });
    expect(without.find((account) => account.id === pastorNequi)?.balance).toBe(0n);
  });
});

describe('an income or an expense in the account chosen', () => {
  it('is saved in that account, with the channel of the account while it lives', async () => {
    const saved = await income(pastorNequi, '40.000');

    expect(saved).toMatchObject({ accountId: pastorNequi, channel: 'TRANSFER' });
    expect(await stored(saved.id)).toEqual({ account: 'Nequi del pastor', channel: 'TRANSFER', toAccount: null, toChannel: null });
  });

  it('refuses an account of another church or a deactivated one', async () => {
    await expect(income(b.cashId, '1.000')).rejects.toMatchObject({ errors: ['La cuenta no existe.'] });
    const old = await addAccount(a, 'Cuenta vieja', false);
    await expect(income(old, '1.000')).rejects.toMatchObject({
      errors: ['La cuenta «Cuenta vieja» está desactivada: reactívela o elija otra.'],
    });
  });

  it('moves to another account while it is pending, and the audit log says so with the account', async () => {
    const saved = await expense(a.cashId, '25.000');

    await editEntry(db, a.treasurerId, saved.id, {
      date: '2026-12-05', concept: 'Gasto', amount: '25.000', fundId: fund('OFFERINGS'), accountId: pastorNequi,
      ministryId, lineItemId: '', relatedParty: false,
    });

    expect(await stored(saved.id)).toEqual({ account: 'Nequi del pastor', channel: 'TRANSFER', toAccount: null, toChannel: null });
    const updated = (await auditLog(a.churchId)).find((entry) => entry.action === 'entry.updated');
    expect(updated.before).toMatchObject({ accountId: a.cashId });
    expect(updated.after).toMatchObject({ accountId: pastorNequi });
    expect(updated.after).not.toHaveProperty('channel');
  });

  it('warns when an expense leaves its account below zero, and saves it anyway', async () => {
    await income(a.cashId, '100.000');

    const saved = await expense(pastorNequi, '60.000');

    expect(saved.warnings).toContainEqual({
      code: 'ACCOUNT_NEGATIVE',
      message: 'Este gasto deja «Nequi del pastor» en −$60.000. Revise que la plata salió de esa cuenta.',
    });
    expect(await balances()).toContainEqual(['Nequi del pastor', -6_000_000n]);
  });

  it('keeps a transfer between funds in the account chosen', async () => {
    const saved = await recordFundTransfer(db, a.treasurerId, {
      date: '2026-12-06', concept: 'Al Diezmo de diezmos', amount: '5.000', fromFundId: fund('OFFERINGS'), toFundId: fund('TITHE_OF_TITHES'), accountId: pastorNequi,
    });

    expect(await stored(saved.id)).toMatchObject({ account: 'Nequi del pastor', toAccount: null });
  });
});

describe('a transfer between accounts', () => {
  it('moves the balance from one account to another without changing the total or the funds', async () => {
    await income(a.nequiId, '300.000');
    const before = await getLedger(db, a.treasurerId);

    const saved = await transfer(a.nequiId, pastorNequi, '200.000');

    const after = await getLedger(db, a.treasurerId);
    expect(after.byAccount.map((item) => [item.name, item.balance])).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 10_000_000n],
      ['Nequi del pastor', 20_000_000n],
    ]);
    expect(after.total).toBe(before.total);
    expect(after.byFund).toEqual(before.byFund);
    expect(saved).toMatchObject({ concept: 'Traslado entre cuentas', warnings: [] });
    expect(await stored(saved.id)).toEqual({ account: 'Nequi del tesorero', channel: 'TRANSFER', toAccount: 'Nequi del pastor', toChannel: 'TRANSFER' });
    expect(after.rows.at(-1)).toMatchObject({ transfer: { toAccountName: 'Nequi del pastor' }, accountName: 'Nequi del tesorero' });
  });

  it('takes the cash to a digital account', async () => {
    await income(a.cashId, '50.000');

    const saved = await transfer(a.cashId, pastorNequi, '50.000');

    expect(await stored(saved.id)).toEqual({ account: 'Efectivo', channel: 'CASH', toAccount: 'Nequi del pastor', toChannel: 'TRANSFER' });
    expect(await balances()).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 0n],
      ['Nequi del pastor', 5_000_000n],
    ]);
  });

  it('does not let the same account be the origin and the destination', async () => {
    await expect(transfer(pastorNequi, pastorNequi, '1.000')).rejects.toMatchObject({
      errors: ['La cuenta de origen y la de destino deben ser distintas.'],
    });
  });

  it('warns when it leaves the account of origin below zero', async () => {
    const saved = await transfer(pastorNequi, a.cashId, '10.000');

    expect(saved.warnings).toEqual([{ code: 'ACCOUNT_NEGATIVE', message: 'Este traslado deja «Nequi del pastor» en −$10.000.' }]);
  });

  it('logs both accounts in the audit log', async () => {
    const saved = await transfer(a.nequiId, pastorNequi, '1.000');

    const created = (await auditLog(a.churchId)).find((entry) => entry.action === 'entry.created' && entry.entityId === saved.id);
    expect(created.after).toMatchObject({ type: 'CHANNEL_TRANSFER', accountId: a.nequiId, toAccountId: pastorNequi });
  });
});

describe('a reversal', () => {
  it('stays in the accounts of the entry it reverses, and gives each one back its balance', async () => {
    await income(a.nequiId, '300.000');
    const moved = await transfer(a.nequiId, pastorNequi, '200.000');
    const spent = await expense(pastorNequi, '20.000');
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

    const back = await reverseEntry(db, a.treasurerId, moved.id, { reason: 'Era a otra cuenta' }, new Date('2026-12-08T15:00:00Z'));
    const refund = await reverseEntry(db, a.treasurerId, spent.id, { reason: 'Se devolvió' }, new Date('2026-12-08T15:00:00Z'));

    expect(await stored(back.id)).toEqual({ account: 'Nequi del tesorero', channel: 'TRANSFER', toAccount: 'Nequi del pastor', toChannel: 'TRANSFER' });
    expect(await stored(refund.id)).toMatchObject({ account: 'Nequi del pastor' });
    expect(await balances()).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 30_000_000n],
      ['Nequi del pastor', 0n],
    ]);
  });
});
