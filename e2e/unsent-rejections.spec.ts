import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { listMoneyAccounts, setMoneyAccountActive } from '../src/server/treasury';
import { openRecord, pickAccount, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

test.afterAll(async () => {
  await owner.$disconnect();
});

async function prepare(kind: string, tag: string) {
  const church = registerChurch(kind, 'Ana Sinred', tag);
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, userId))!.id;
  await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'e2e' });
  return { ...church, churchId, userId, kind };
}

async function deactivateNequi(userId: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const account = (await listMoneyAccounts(db, userId)).find((candidate) => candidate.name === 'Nequi del tesorero')!;
    await setMoneyAccountActive(db, userId, account.id, false);
  } finally {
    await db.$disconnect();
  }
}

async function offering(page: Page, { amount, account, concept }: { amount: string; account: string; concept: string }) {
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, account);
  await form.getByLabel('Concepto').fill(concept);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form).toHaveCount(0);
}

const savedTimes = (churchId: string, concept: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    const [{ times }] = await tx.$queryRaw<{ times: bigint }[]>`SELECT count(*) AS times FROM entries WHERE church_id = ${churchId}::uuid AND concept = ${concept}`;
    return Number(times);
  });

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

const redBar = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

const counter = (page: Page, count: number) => page.getByLabel(`${count} sin enviar`).filter({ visible: true }).first();

async function rejectOneOfThree(page: Page, context: BrowserContext, church: Awaited<ReturnType<typeof prepare>>) {
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => keptInBrowser(page)).toContain('lastReconciliation');

  await context.setOffline(true);
  await page.reload();
  await offering(page, { amount: '46000', account: 'Nequi del tesorero', concept: `Ofrenda rechazada ${church.kind}` });
  await offering(page, { amount: '20000', account: 'Efectivo', concept: `Ofrenda dos ${church.kind}` });
  await offering(page, { amount: '30000', account: 'Efectivo', concept: `Ofrenda tres ${church.kind}` });
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión' })).toHaveText('Sin conexión · 3 sin enviar');

  await deactivateNequi(church.userId);
  await context.setOffline(false);
  await expect.poll(() => savedTimes(church.churchId, `Ofrenda tres ${church.kind}`), { timeout: 30_000 }).toBe(1);
}

test('what the server refuses stays with its reason, the rest is sent, and the menu counts it', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('rechazo', attemptTag(testInfo));
  await rejectOneOfThree(page, context, church);

  await expect(redBar(page, '1 registro no se pudo enviar')).toBeVisible({ timeout: 20_000 });
  expect(await savedTimes(church.churchId, `Ofrenda dos ${church.kind}`)).toBe(1);
  expect(await savedTimes(church.churchId, `Ofrenda rechazada ${church.kind}`)).toBe(0);
  await expect(counter(page, 1)).toBeVisible();

  await redBar(page, '1 registro no se pudo enviar').getByRole('link', { name: 'Revisar' }).click();
  await expect(page).toHaveURL(/\/sin-enviar$/);
  await expect(page.getByRole('heading', { name: 'Sin enviar', level: 1 })).toBeVisible();
  await expect(page.getByText('No se pudo enviar (1)')).toBeVisible();
  await expect(page.getByText(/La cuenta «Nequi del tesorero» está desactivada/)).toBeVisible();
  await expect(page.getByText('+$46.000')).toBeVisible();

  await page.getByRole('button', { name: 'Corregir y reenviar' }).click();
  const form = page.getByRole('dialog', { name: 'Corregir y reenviar' });
  await expect(form.getByLabel('Monto')).toHaveValue('46.000');
  await pickAccount(form, 'Efectivo');
  await form.getByRole('button', { name: 'Reenviar' }).click();

  await expect.poll(() => savedTimes(church.churchId, `Ofrenda rechazada ${church.kind}`), { timeout: 30_000 }).toBe(1);
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(redBar(page, 'no se pudo enviar')).toHaveCount(0);
  await expect(page.getByLabel(/sin enviar$/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible();
  expect(await savedTimes(church.churchId, `Ofrenda rechazada ${church.kind}`)).toBe(1);
  expect(await savedTimes(church.churchId, `Ofrenda dos ${church.kind}`)).toBe(1);
  expect(await savedTimes(church.churchId, `Ofrenda tres ${church.kind}`)).toBe(1);
});

test('discarding what was refused removes it from the device and never reaches the book', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('descarte', attemptTag(testInfo));
  await rejectOneOfThree(page, context, church);
  await expect(redBar(page, '1 registro no se pudo enviar')).toBeVisible({ timeout: 20_000 });

  await page.goto('/sin-enviar');
  await expect(page.getByText('No se pudo enviar (1)')).toBeVisible();
  await page.getByRole('button', { name: 'Descartar' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('¿Descartar el registro?')).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('No se pudo enviar (1)')).toBeVisible();

  await page.getByRole('button', { name: 'Descartar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();

  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible();
  await expect(redBar(page, 'no se pudo enviar')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible();
  expect(await savedTimes(church.churchId, `Ofrenda rechazada ${church.kind}`)).toBe(0);
  expect(await savedTimes(church.churchId, `Ofrenda dos ${church.kind}`)).toBe(1);
});
