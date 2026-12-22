import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { localDate } from '../src/domain/time';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { createFund, inChurchOf, listFunds, listMinistries, listMoneyAccounts } from '../src/server/treasury';
import { entryLine, isPhone, openAccountTransfer, openRecord, pickAccount, pickFund } from './ledger-page';
import { goTo, signOut } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

test.afterAll(async () => {
  await owner.$disconnect();
});

type Church = ReturnType<typeof registerChurch> & { churchId: string; kind: string };

async function prepare(kind: string, tag: string, offline = true): Promise<Church> {
  const church = registerChurch(kind, 'Ana Sinred', tag);
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, userId))!.id;
  await flags.set(owner, { key: 'offline-mode', enabled: offline, churchId, operator: 'e2e' });
  await flags.set(owner, { key: 'table-download', enabled: true, churchId, operator: 'e2e' });
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const ministryId = (await listMinistries(db, userId, { activeOnly: true }))[0].id;
    const date = new Date(`${localDate(new Date())}T00:00:00Z`);
    await inChurchOf(db, userId, ({ tx }) =>
      tx.entry.createMany({
        data: [
          { type: 'INCOME' as const, incomeClass: 'OFFERING' as const, concept: `Ofrenda del culto ${kind}`, amount: '412000.00' },
          { type: 'INCOME' as const, incomeClass: 'OFFERING' as const, concept: `Ofrenda de la vigilia ${kind}`, amount: '120000.00' },
          { type: 'EXPENSE' as const, concept: `Refrigerio inventado ${kind}`, amount: '38000.00', ministryId },
        ].map((entry) => ({ ...entry, id: randomUUID(), churchId, date, fundId, accountId, recordedBy: userId })),
      }),
    );
  } finally {
    await db.$disconnect();
  }
  return { ...church, churchId, kind };
}

const keptInBrowser = (page: Page) =>
  page.evaluate(async () => {
    const texts: string[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const opening = indexedDB.open(name);
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      for (const store of db.objectStoreNames) {
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const reading = db.transaction(store).objectStore(store).getAll();
          reading.onsuccess = () => resolve(reading.result);
          reading.onerror = () => reject(reading.error);
        });
        texts.push(JSON.stringify(all, (_, value) => (typeof value === 'bigint' ? value.toString() : value)));
      }
      db.close();
    }
    return texts.join('\n');
  });

const appCaches = (page: Page) => page.evaluate(async () => (await caches.keys()).length);

const workers = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

const seen = (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first();

async function readyOffline(page: Page, kind: string) {
  await expect(seen(page, `Refrigerio inventado ${kind}`)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => keptInBrowser(page)).toContain(`Refrigerio inventado ${kind}`);
}

const bar = (page: Page) => page.getByRole('status').filter({ hasText: 'Sin conexión' });

const recordButton = (page: Page) => page.getByRole('button', { name: isPhone(page) ? 'Registrar' : 'Registrar ingreso', exact: true });

test('with the flag on, the Libro and Inicio open without network after reloading, with the figures of the copy and its time', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('sinred', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await expect(page.getByRole('region', { name: 'Saldos', exact: true })).toContainText('$494.000');
  await goTo(page, 'Libro');
  await expect(seen(page, `Refrigerio inventado ${church.kind}`)).toBeVisible();
  await readyOffline(page, church.kind);
  await expect(bar(page)).toHaveCount(0);

  await context.setOffline(true);
  await expect(bar(page)).toBeVisible();
  await expect(recordButton(page)).toBeEnabled();
  await expect(seen(page, 'Necesita conexión')).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/libro$/);
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Copia guardada de hoy, \d{1,2}:\d{2} [ap]\. m\.$/)).toBeVisible();
  await expect(page.getByText('Sin conexión, los filtros buscan en la Copia guardada.')).toBeVisible();
  for (const concept of ['Ofrenda del culto', 'Ofrenda de la vigilia', 'Refrigerio inventado']) {
    await expect(seen(page, `${concept} ${church.kind}`)).toBeVisible();
  }
  await expect(recordButton(page)).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Descargar Excel' }).filter({ visible: true }).first()).toBeDisabled();

  await goTo(page, 'Inicio');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Saldos', exact: true })).toContainText('$494.000');
  await expect(page.getByText(/^Copia guardada de hoy, /)).toBeVisible();

  await page.goto('/conciliacion');
  await expect(page.getByText('Este dispositivo no guardó la Conciliación. Ábrala con conexión para tenerla sin ella.')).toBeVisible();
  await page.goto('/bitacora');
  await expect(page.getByRole('heading', { name: 'Esta pantalla necesita conexión' })).toBeVisible();
  await page.goto('/libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();

  await context.setOffline(false);
  await expect(bar(page)).toHaveCount(0);
  await expect(seen(page, `Refrigerio inventado ${church.kind}`)).toBeVisible();
});

test('a pastor sees the Libro and the Saldos without network, without Registrar', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('sinred-pastor', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await enterAsNewPastor(page, church);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);

  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toBeVisible();
  await expect(seen(page, `Refrigerio inventado ${church.kind}`)).toBeVisible();
  await expect(page.getByText('Usted consulta el libro. Los movimientos los registra el tesorero.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Registrar/ })).toHaveCount(0);

  await goTo(page, 'Inicio');
  await expect(page.getByRole('region', { name: 'Saldos', exact: true })).toContainText('$494.000');
  await expect(page.getByText('Samuel Ortiz · Pastor')).toBeVisible();
});

test('signing out leaves nothing of the copy, and whoever enters next never sees the copy of the one before', async ({ page, context }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const first = await prepare('copia-uno', tag);
  const second = await prepare('copia-dos', tag);

  await signInAndAccept(page, first);
  await goTo(page, 'Libro');
  await readyOffline(page, first.kind);

  await context.clearCookies();
  await signInAndAccept(page, second);
  await goTo(page, 'Libro');
  await readyOffline(page, second.kind);
  expect(await keptInBrowser(page)).not.toContain(first.kind);

  await context.setOffline(true);
  await page.reload();
  await expect(seen(page, `Refrigerio inventado ${second.kind}`)).toBeVisible();
  await expect(page.getByText(`Refrigerio inventado ${first.kind}`)).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();

  await signOut(page);
  await expect.poll(() => keptInBrowser(page)).toBe('');
});

test('with the flag off, the app is the one of today and no service worker is left', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('sin-flag', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  expect(await workers(page)).toBe(1);

  await flags.set(owner, { key: 'offline-mode', enabled: false, churchId: church.churchId, operator: 'e2e' });
  await page.reload();
  await expect(seen(page, `Refrigerio inventado ${church.kind}`)).toBeVisible();
  await expect.poll(() => appCaches(page)).toBe(0);
  await expect.poll(() => keptInBrowser(page)).toBe('');
  await expect.poll(() => workers(page)).toBe(0);
  await page.goto('/libro');
  await expect(seen(page, `Refrigerio inventado ${church.kind}`)).toBeVisible();
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();

  await context.setOffline(true);
  await expect(bar(page)).toHaveCount(0);
  await expect(recordButton(page)).toBeEnabled();
  await expect(page.reload()).rejects.toThrow();
});

async function recordWithoutNetwork(page: Page, { kind, amount, account = 'Efectivo', concept }: { kind: 'Diezmo' | 'Ofrenda'; amount: string; account?: string; concept?: string }) {
  const form = await openRecord(page, 'Ingreso');
  await expect(form.getByText(/^Sin conexión: queda sin enviar en este/)).toBeVisible();
  await pickFund(form, kind);
  if (kind === 'Diezmo') await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, account);
  if (concept) await form.getByLabel('Concepto').fill(concept);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  if (kind === 'Diezmo') {
    await expect(form.getByRole('status')).toHaveText(/Quedó sin enviar en este/);
    await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  }
  await expect(form).toHaveCount(0);
}

const unsentMarks = (page: Page) => page.getByRole('main').getByText('Sin enviar', { exact: true }).filter({ visible: true });

const savedOffline = (churchId: string, kind: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ concept: string; amount: string; times: bigint; device: Date | null }[]>`
      SELECT e.concept, e.amount::text AS amount, count(*) OVER (PARTITION BY e.concept, e.amount) AS times, a.device_at AS device
      FROM entries e JOIN audit_logs a ON a.entity_id = e.id AND a.action = 'entry.created'
      WHERE e.church_id = ${churchId}::uuid AND (e.concept = ${`Ofrenda de la noche ${kind}`} OR e.concept LIKE 'Diezmo%')
      ORDER BY a.seq`;
  });

test('with the flag on, incomes recorded without network show marked, add up, and are sent once and in order when it comes back', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('sin-enviar', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);

  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión');
  await recordWithoutNetwork(page, { kind: 'Diezmo', amount: '50000' });
  await recordWithoutNetwork(page, { kind: 'Ofrenda', amount: '300000', concept: `Ofrenda de la noche ${church.kind}` });
  await recordWithoutNetwork(page, { kind: 'Diezmo', amount: '120000', account: 'Nequi del tesorero' });

  await expect(bar(page)).toHaveText('Sin conexión · 3 sin enviar');
  await expect(unsentMarks(page)).toHaveCount(3);
  await expect(entryLine(page, `Ofrenda de la noche ${church.kind}`).filter({ visible: true }).first()).toContainText('Sin enviar');
  await expect(page.getByRole('region', { name: 'Saldos por cuenta' })).toContainText('$964.000');

  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión · 3 sin enviar');
  await expect(unsentMarks(page)).toHaveCount(3);
  await goTo(page, 'Inicio');
  await expect(page.getByRole('region', { name: 'Saldos', exact: true })).toContainText('$964.000');
  await goTo(page, 'Libro');

  await context.setOffline(false);
  await expect.poll(async () => (await savedOffline(church.churchId, church.kind)).length, { timeout: 30_000 }).toBe(3);
  await expect(page.getByRole('status').filter({ hasText: /Enviando…|Sin conexión/ })).toHaveCount(0, { timeout: 20_000 });
  await expect(unsentMarks(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Saldos por cuenta' })).toContainText('$964.000');

  const saved = await savedOffline(church.churchId, church.kind);
  expect(saved.map(({ concept, amount, times }) => [concept, amount, Number(times)])).toEqual([
    ['Diezmo anónimo', '50000.00', 1],
    [`Ofrenda de la noche ${church.kind}`, '300000.00', 1],
    ['Diezmo anónimo', '120000.00', 1],
  ]);
  expect(saved.every(({ device }) => device instanceof Date)).toBe(true);

  await page.reload();
  await expect(unsentMarks(page)).toHaveCount(0);
  expect(await savedOffline(church.churchId, church.kind)).toHaveLength(3);
});

const movementsOf = (churchId: string, kind: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ concept: string; type: string; amount: string; times: bigint; device: Date | null }[]>`
      SELECT e.concept, e.type::text AS type, e.amount::text AS amount, count(*) OVER (PARTITION BY e.concept, e.amount) AS times, a.device_at AS device
      FROM entries e JOIN audit_logs a ON a.entity_id = e.id AND a.action = 'entry.created'
      WHERE e.church_id = ${churchId}::uuid AND (e.concept = ${`Pago de energía ${kind}`} OR e.concept = 'Traslado entre cuentas')
      ORDER BY a.seq`;
  });

const outflowsOf = (churchId: string, kind: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ concept: string; amount: string; times: bigint; device: Date | null }[]>`
      SELECT o.concept, o.amount::text AS amount, count(*) OVER (PARTITION BY o.concept, o.amount) AS times, a.device_at AS device
      FROM fund_entries o JOIN audit_logs a ON a.entity_id = o.id AND a.action = 'outflow.created'
      WHERE o.church_id = ${churchId}::uuid AND o.concept = ${`Compra de pintura ${kind}`}
      ORDER BY a.seq`;
  });

test('with the flag on, an expense, an account transfer and an outflow recorded without network show marked, add up, and are sent once when it comes back', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('gasto-sin-red', attemptTag(testInfo));
  const db = createDb(process.env.DATABASE_URL_APP!);
  const fundName = `Fondo sin red ${church.kind}`;
  let fundId: string;
  try {
    const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
    fundId = (await createFund(db, userId, { name: fundName, openingBalance: '500000' })).id;
  } finally {
    await db.$disconnect();
  }
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  await page.goto(`/fondos/${fundId}`);
  await expect(page.getByText('Saldo del fondo')).toBeVisible();
  await expect.poll(() => keptInBrowser(page)).toContain(fundName);
  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión');

  const expense = await openRecord(page, 'Gasto');
  await expect(expense.getByText(/^Sin conexión: queda sin enviar en este/)).toBeVisible();
  await expense.getByLabel('Ministerio').selectOption({ index: 1 });
  await expense.getByLabel('Monto').pressSequentially('75000');
  await expense.getByLabel('Concepto').fill(`Pago de energía ${church.kind}`);
  await expense.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(expense).toHaveCount(0);

  const transfer = await openAccountTransfer(page);
  await expect(transfer.getByText(/^Sin conexión: queda sin enviar en este/)).toBeVisible();
  await transfer.getByLabel('Monto').pressSequentially('200000');
  await pickAccountIn(transfer, 'Cuenta de origen', 'Efectivo');
  await pickAccountIn(transfer, 'Cuenta de destino', 'Nequi del tesorero');
  await transfer.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(transfer).toHaveCount(0);

  await expect(bar(page)).toHaveText('Sin conexión · 2 sin enviar');
  await expect(unsentMarks(page)).toHaveCount(2);
  await expect(entryLine(page, `Pago de energía ${church.kind}`).filter({ visible: true }).first()).toContainText('Sin enviar');
  await expect(page.getByText('−$75.000 sin enviar').filter({ visible: true }).first()).toBeVisible();

  await goTo(page, 'Inicio');
  await expect(page.getByRole('region', { name: 'Saldos', exact: true })).toContainText('Incluye −$75.000 sin enviar');
  await page.getByRole('link', { name: new RegExp(fundName) }).click();
  await expect(page.getByText('Saldo del fondo').locator('..')).toContainText('$500.000');
  const outflow = page.getByRole('form', { name: 'Registrar salida' });
  await expect(outflow.getByText(/^Sin conexión: queda sin enviar en este/)).toBeVisible();
  await outflow.getByLabel('Concepto').fill(`Compra de pintura ${church.kind}`);
  await outflow.getByLabel('Monto').fill('90000');
  await outflow.getByRole('button', { name: 'Registrar salida' }).click();
  await expect(page.getByRole('listitem', { name: `Compra de pintura ${church.kind}` })).toContainText('Sin enviar');
  await expect(page.getByText('Saldo del fondo').locator('..')).toContainText('$410.000');
  await expect(bar(page)).toHaveText('Sin conexión · 3 sin enviar');

  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión · 3 sin enviar');
  await expect(page.getByText('Saldo del fondo').locator('..')).toContainText('$410.000');

  await context.setOffline(false);
  await expect.poll(async () => (await movementsOf(church.churchId, church.kind)).length, { timeout: 30_000 }).toBe(2);
  await expect.poll(async () => (await outflowsOf(church.churchId, church.kind)).length, { timeout: 30_000 }).toBe(1);
  await expect(page.getByRole('status').filter({ hasText: /Enviando…|Sin conexión/ })).toHaveCount(0, { timeout: 20_000 });
  await expect(unsentMarks(page)).toHaveCount(0);
  await expect(page.getByText('Saldo del fondo').locator('..')).toContainText('$410.000');

  const moved = await movementsOf(church.churchId, church.kind);
  expect(moved.map(({ concept, type, amount, times }) => [concept, type, amount, Number(times)])).toEqual([
    [`Pago de energía ${church.kind}`, 'EXPENSE', '75000.00', 1],
    ['Traslado entre cuentas', 'ACCOUNT_TRANSFER', '200000.00', 1],
  ]);
  const outflows = await outflowsOf(church.churchId, church.kind);
  expect(outflows.map(({ concept, amount, times }) => [concept, amount, Number(times)])).toEqual([[`Compra de pintura ${church.kind}`, '90000.00', 1]]);
  expect([...moved, ...outflows].every(({ device }) => device instanceof Date)).toBe(true);

  await page.reload();
  expect(await movementsOf(church.churchId, church.kind)).toHaveLength(2);
  expect(await outflowsOf(church.churchId, church.kind)).toHaveLength(1);
});

async function pickAccountIn(form: Locator, group: string, name: string) {
  await form.getByRole('radiogroup', { name: group }).getByRole('radio', { name: new RegExp(`^${name}( |$)`) }).check({ force: true });
}
