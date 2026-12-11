import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  createLineItem,
  deleteOutflow,
  editOutflow,
  getFundLedger,
  getFundsOverview,
  listAuditLog,
  listFunds,
  listLineItems,
  recordOutflow,
  renameFund,
  setFundActive,
} from './treasury';

/**
 * The screen Fondos (issue 172): a fund is born with its transfer line item
 * and, if it had money on paper, with its opening balance; it is deactivated
 * only with nothing, and its line item goes with it.
 */
const db = createDb(process.env.DATABASE_URL_APP!);

/** 8 p. m. of 6-dic in Colombia, already 7-dic in UTC. */
const NOW = new Date('2026-12-07T01:00:00Z');

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const lineItemsTo = async (fundId: string, userId = a.treasurerId) =>
  (await listLineItems(db, userId)).filter((item) => item.toFundId === fundId);

/** The audit entries of the church in the order they were written: those of one transaction share `created_at`. */
const auditLog = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (
      await client.query(
        `SELECT user_id AS "userId", action, entity, entity_id AS "entityId", before, after
         FROM audit_logs WHERE action <> 'church.created' ORDER BY seq`,
      )
    ).rows,
  );

const outflow = (amount: string) => ({ date: '2026-12-07', concept: 'Pintura del salón', amount });

describe('creating a fund', () => {
  it('creates its transfer line item, with its name and ready for the distribution', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones' });

    const [item] = await lineItemsTo(fund.id);
    expect(item).toMatchObject({ name: 'Misiones', type: 'TRANSFER', kind: 'REGULAR', active: true, ministryId: null });
    expect((await listLineItems(db, a.treasurerId, { activeOnly: true })).map((other) => other.name)).toContain('Misiones');
    expect(await auditLog(a.churchId)).toEqual([
      expect.objectContaining({ action: 'fund.created', entityId: fund.id }),
      expect.objectContaining({
        userId: a.treasurerId,
        action: 'lineItem.created',
        entity: 'LineItem',
        entityId: item.id,
        after: { name: 'Misiones', kind: 'REGULAR', type: 'TRANSFER', ministryId: null, toFundId: fund.id, active: true },
      }),
    ]);
  });

  it('has no movements without an opening balance', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones' });

    expect(await getFundLedger(db, a.treasurerId, fund.id)).toMatchObject({ rows: [], balance: 0n });
  });

  it('takes what it had on paper as its first entry, dated today in Colombia, and the log says so', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);

    expect(await getFundLedger(db, a.treasurerId, fund.id)).toMatchObject({
      balance: 20_000_000n,
      rows: [{ source: 'OPENING', concept: 'Saldo inicial', date: '2026-12-06', in: 20_000_000n, out: null }],
    });
    expect((await auditLog(a.churchId))[0]).toMatchObject({
      action: 'fund.created',
      after: { name: 'Misiones', kind: 'REGULAR', active: true, restricted: false, openingBalance: '200000.00' },
    });
    const logged = (await listAuditLog(db, a.pastorId)).rows.find((row) => row.entity === 'Fund')!;
    expect(logged.changes).toContainEqual({ field: 'Saldo inicial', before: null, after: '$200.000' });
  });

  it('keeps the opening balance out of the outflows: it is neither corrected nor deleted as one', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);
    const [opening] = (await getFundLedger(db, a.treasurerId, fund.id))!.rows;

    await expect(editOutflow(db, a.treasurerId, opening.id, outflow('1.000'))).rejects.toMatchObject({ errors: ['La salida no existe.'] });
    await expect(deleteOutflow(db, a.treasurerId, opening.id)).rejects.toMatchObject({ errors: ['La salida no existe.'] });
    expect(await getFundLedger(db, a.treasurerId, fund.id)).toMatchObject({ balance: 20_000_000n });
  });

  it('counts the opening balance before warning of a fund left below zero', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);

    expect((await recordOutflow(db, a.treasurerId, fund.id, outflow('200.000'))).warnings).toEqual([]);
    expect((await recordOutflow(db, a.treasurerId, fund.id, outflow('1.000'))).warnings).toMatchObject([{ code: 'FUND_NEGATIVE' }]);
  });

  it('saves nothing when the name is taken or the opening balance is wrong', async () => {
    await expect(createFund(db, a.treasurerId, { name: 'diezmo de diezmos' })).rejects.toMatchObject({
      errors: ['Ya hay un fondo con ese nombre. Use otro.'],
    });
    await expect(createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '10,5' })).rejects.toMatchObject({
      errors: ['El saldo inicial debe ser en pesos enteros, como 150.000.'],
    });

    expect(await listFunds(db, a.treasurerId)).toHaveLength(2);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('names the line item as the transfer when another already has the name', async () => {
    await createLineItem(db, a.treasurerId, { name: 'Misiones' });

    const fund = await createFund(db, a.treasurerId, { name: 'Misiones' });

    expect(await lineItemsTo(fund.id)).toMatchObject([{ name: 'Misiones (traslado)' }]);
  });
});

describe('renaming a fund', () => {
  it('keeps its line item pointing to it', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones' });

    await renameFund(db, a.treasurerId, fund.id, 'Misiones y obra social');

    expect(await lineItemsTo(fund.id)).toMatchObject([{ name: 'Misiones', active: true }]);
  });
});

describe('deactivating a fund', () => {
  it('is refused while it holds money, and changes nothing', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);
    const logged = (await auditLog(a.churchId)).length;

    await expect(setFundActive(db, a.treasurerId, fund.id, false)).rejects.toMatchObject({
      errors: ['No se puede desactivar: el fondo tiene $200.000. Cuando sus salidas lo dejen en $0, podrá desactivarlo.'],
    });

    expect(await lineItemsTo(fund.id)).toMatchObject([{ active: true }]);
    expect(await auditLog(a.churchId)).toHaveLength(logged);
  });

  it('once its outflows leave it with nothing, deactivates it and its line item, and reactivating brings both back', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);
    await recordOutflow(db, a.treasurerId, fund.id, outflow('200.000'));
    const [item] = await lineItemsTo(fund.id);
    const logged = (await auditLog(a.churchId)).length;

    expect(await setFundActive(db, a.treasurerId, fund.id, false)).toMatchObject({ active: false });
    expect(await lineItemsTo(fund.id)).toMatchObject([{ active: false }]);

    expect(await setFundActive(db, a.treasurerId, fund.id, true)).toMatchObject({ active: true });
    expect(await lineItemsTo(fund.id)).toMatchObject([{ active: true }]);

    expect((await auditLog(a.churchId)).slice(logged).map(({ action, entityId }) => ({ action, entityId }))).toEqual([
      { action: 'fund.deactivated', entityId: fund.id },
      { action: 'lineItem.deactivated', entityId: item.id },
      { action: 'fund.activated', entityId: fund.id },
      { action: 'lineItem.activated', entityId: item.id },
    ]);
  });
});

describe('the outflows of a deactivated fund', () => {
  /** A fund deactivated once an outflow left it with nothing. */
  async function deactivated() {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);
    const saved = await recordOutflow(db, a.treasurerId, fund.id, outflow('200.000'));
    return { fund, saved };
  }

  const refused = (what: string) => ({ errors: [`El fondo «Misiones» está desactivado: reactívelo para ${what}.`] });

  it('are not recorded, corrected nor deleted, so it stays with nothing', async () => {
    const { fund, saved } = await deactivated();
    await setFundActive(db, a.treasurerId, fund.id, false);
    const logged = (await auditLog(a.churchId)).length;

    await expect(recordOutflow(db, a.treasurerId, fund.id, outflow('50.000'))).rejects.toMatchObject(refused('registrar salidas'));
    await expect(editOutflow(db, a.treasurerId, saved.id, outflow('50.000'))).rejects.toMatchObject(refused('corregir sus salidas'));
    await expect(deleteOutflow(db, a.treasurerId, saved.id)).rejects.toMatchObject(refused('borrar sus salidas'));

    expect(await getFundLedger(db, a.treasurerId, fund.id)).toMatchObject({ balance: 0n, rows: [{ id: saved.id }, { source: 'OPENING' }] });
    expect(await auditLog(a.churchId)).toHaveLength(logged);
  });

  it('wait for a deactivation in progress, so the fund never ends deactivated with money', async () => {
    const { fund, saved } = await deactivated();
    let attempt: Promise<unknown> | undefined;

    // Another session is deactivating the fund and has not committed yet.
    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query('SELECT id FROM funds WHERE id = $1 FOR UPDATE', [fund.id]);
      await client.query('UPDATE funds SET active = false WHERE id = $1', [fund.id]);
      attempt = deleteOutflow(db, a.treasurerId, saved.id).then(
        () => 'deleted',
        (error: { errors: string[] }) => error,
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    expect(await attempt).toMatchObject(refused('borrar sus salidas'));
  });
});

describe('the screen Fondos', () => {
  it('has each set-aside fund with its balance and last movement, for the treasurer and the pastor', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones', openingBalance: '200.000' }, NOW);

    const overview = await getFundsOverview(db, a.treasurerId);

    expect(overview).toMatchObject({
      funds: [
        { name: 'Diezmo de diezmos', balance: 0n, last: 'Sin movimientos todavía' },
        { id: fund.id, name: 'Misiones', balance: 20_000_000n, last: 'Entró $200.000 · Saldo inicial · 6-dic-2026' },
      ],
      inactive: [],
      total: 20_000_000n,
    });
    expect(await getFundsOverview(db, a.pastorId)).toEqual(overview);
  });

  it('keeps a deactivated fund apart, with the day it was deactivated', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Misiones' });
    await setFundActive(db, a.treasurerId, fund.id, false);

    const { funds, inactive } = await getFundsOverview(db, a.treasurerId);

    expect(funds.map((card) => card.name)).toEqual(['Diezmo de diezmos']);
    expect(inactive).toEqual([{ id: fund.id, name: 'Misiones', balance: 0n, deactivatedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);
  });

  it('shows nothing of another church: neither its funds, nor their money, nor their line items', async () => {
    const theirs = await createFund(db, b.treasurerId, { name: 'Protemplo', openingBalance: '900.000' }, NOW);

    const overview = await getFundsOverview(db, a.treasurerId);

    expect(overview.funds.map((card) => card.name)).toEqual(['Diezmo de diezmos']);
    expect(overview.total).toBe(0n);
    expect(await lineItemsTo(theirs.id)).toEqual([]);
    await expect(setFundActive(db, a.treasurerId, theirs.id, false)).rejects.toMatchObject({ errors: ['El fondo no existe.'] });
    const seen = await asApp({ churchId: a.churchId }, async (client) => (await client.query('SELECT * FROM fund_entries')).rows);
    expect(seen).toEqual([]);
  });
});
