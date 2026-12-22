import { expect, test, type Page } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

test.afterAll(async () => {
  await owner.$disconnect();
});

const UNSURE =
  'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';

async function prepare(kind: string, tag: string, offline: boolean) {
  const church = registerChurch(kind, 'Ana Sinred', tag);
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, userId))!.id;
  await flags.set(owner, { key: 'offline-mode', enabled: offline, churchId, operator: 'e2e' });
  return { ...church, churchId, kind };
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

const unsentMarks = (page: Page) => page.getByRole('main').getByText('Sin enviar', { exact: true }).filter({ visible: true });

async function holdFirstAnswer(page: Page) {
  let held = 0;
  await page.route('**/libro', async (route) => {
    if (!route.request().headers()['next-action'] || held++ > 0) return route.fallback();
    await route.fetch();
  });
}

async function fillOffering(page: Page, concept: string) {
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Monto').pressSequentially('46000');
  await form.getByLabel('Concepto').fill(concept);
  return form;
}

test('with the flag on, a save that never answers becomes Sin enviar and the retry does not duplicate it', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('senal-debil', attemptTag(testInfo), true);
  const concept = `Ofrenda señal débil ${church.kind}`;
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => keptInBrowser(page)).toContain('lastReconciliation');

  await holdFirstAnswer(page);
  const form = await fillOffering(page, concept);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();

  await expect(page.getByText(/Quedó sin enviar en este/)).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(UNSURE)).toHaveCount(0);

  await expect.poll(() => savedTimes(church.churchId, concept), { timeout: 30_000 }).toBe(1);
  await expect(unsentMarks(page)).toHaveCount(0, { timeout: 30_000 });
  await page.reload();
  await expect(page.getByText(concept).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(concept).filter({ visible: true })).toHaveCount(1);
  expect(await savedTimes(church.churchId, concept)).toBe(1);
});

test('with the flag off, a save that never answers keeps the notice of today and nothing goes to the device', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('senal-debil-sin-flag', attemptTag(testInfo), false);
  const concept = `Ofrenda señal débil ${church.kind}`;
  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();

  await holdFirstAnswer(page);
  const form = await fillOffering(page, concept);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();

  await expect(form.getByRole('alert')).toHaveText(UNSURE, { timeout: 40_000 });
  await expect(page.getByText(/Quedó sin enviar en este/)).toHaveCount(0);
  expect(await keptInBrowser(page)).not.toContain(concept);
  expect(await savedTimes(church.churchId, concept)).toBe(1);
});
