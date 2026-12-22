import { randomUUID } from 'node:crypto';
import { expect as base, type Page } from '@playwright/test';
import { localDate } from '../src/domain/time';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { inChurchOf, listFunds, listMinistries, listMoneyAccounts } from '../src/server/treasury';
import { isPhone, openRecord, pickAccount, pickFund } from './ledger-page';
import { registerChurch } from './own-church';

const expect = base.configure({ timeout: 20_000 });

export const owner = createDb(process.env.DATABASE_URL!);

export type Church = ReturnType<typeof registerChurch> & { churchId: string; kind: string };

export async function prepare(kind: string, tag: string): Promise<Church> {
  const church = registerChurch(kind, 'Ana Sinred', tag);
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, userId))!.id;
  await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'e2e' });
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const ministryId = (await listMinistries(db, userId, { activeOnly: true }))[0].id;
    const date = new Date(`${localDate(new Date())}T00:00:00Z`);
    await inChurchOf(db, userId, ({ tx }) =>
      tx.entry.create({
        data: { id: randomUUID(), type: 'EXPENSE', concept: `Refrigerio inventado ${kind}`, amount: '38000.00', ministryId, churchId, date, fundId, accountId, recordedBy: userId },
      }),
    );
  } finally {
    await db.$disconnect();
  }
  return { ...church, churchId, kind };
}

export const keptInBrowser = (page: Page) =>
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

export const unsentKept = async (page: Page) => ((await keptInBrowser(page).catch(() => '')).match(/"kind":"INCOME"/g) ?? []).length;

const seen = (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first();

export async function readyOffline(page: Page, kind: string) {
  await expect(seen(page, `Refrigerio inventado ${kind}`)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => keptInBrowser(page)).toContain(`Refrigerio inventado ${kind}`);
}

export const bar = (page: Page) => page.getByRole('status').filter({ hasText: 'Sin conexión' });

export async function recordWithoutNetwork(page: Page, { kind, amount, concept }: { kind: 'Diezmo' | 'Ofrenda'; amount: string; concept?: string }) {
  const form = await openRecord(page, 'Ingreso');
  await expect(form.getByText(/^Sin conexión: queda sin enviar en este/)).toBeVisible();
  await pickFund(form, kind);
  if (kind === 'Diezmo') await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, 'Efectivo');
  if (concept) await form.getByLabel('Concepto').fill(concept);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  if (kind === 'Diezmo') {
    await expect(form.getByRole('status')).toHaveText(/Quedó sin enviar en este/);
    await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  }
  await expect(form).toHaveCount(0);
}

export async function twoWithoutNetwork(page: Page, church: Church) {
  await recordWithoutNetwork(page, { kind: 'Diezmo', amount: '50000' });
  await recordWithoutNetwork(page, { kind: 'Ofrenda', amount: '300000', concept: `Ofrenda de la noche ${church.kind}` });
  await expect(bar(page)).toHaveText('Sin conexión · 2 sin enviar');
}

export async function openSignOut(page: Page) {
  const button = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
  if (isPhone(page) && (await button.count()) === 0) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: /Más/ }).click();
    await expect(page.getByRole('heading', { name: 'Más' })).toBeVisible();
  }
  await button.click();
}

const ENTRY_TIMEOUT = 30_000;

export async function signIn(page: Page, church: Church, accepting = false) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  if (accepting) {
    await expect(page).toHaveURL(/\/privacidad$/, { timeout: ENTRY_TIMEOUT });
    await page.getByLabel(/la iglesia es la responsable/i).check();
    await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  }
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible({ timeout: ENTRY_TIMEOUT });
}

export const registered = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ concept: string; amount: string }[]>`
      SELECT e.concept, e.amount::text AS amount FROM entries e WHERE e.church_id = ${churchId}::uuid AND e.type = 'INCOME' ORDER BY e.amount`;
  });

export async function cutSends(page: Page) {
  await page.route('**/*', (route) => (route.request().headers()['next-action'] || new URL(route.request().url()).pathname === '/api/sin-enviar' ? route.abort('internetdisconnected') : route.fallback()));
}
