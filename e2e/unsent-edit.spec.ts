import { expect as base, test, type Page } from '@playwright/test';
import { goTo } from './navigation';
import { attemptTag } from './own-church';
import { keptInBrowser, owner, prepare, readyOffline, registered, signIn, twoWithoutNetwork, type Church } from './offline-unsent';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

async function openFromMenu(page: Page) {
  const link = page.getByRole('link', { name: /^Sin enviar/ }).filter({ visible: true });
  if ((await link.count()) === 0) await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: /Más/ }).click();
  await link.first().click();
}

async function openUnsentList(page: Page, church: Church, goOffline: (offline: boolean) => Promise<void>) {
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  await goOffline(true);
  await page.reload();
  await twoWithoutNetwork(page, church);
  await openFromMenu(page);
  await expect(page).toHaveURL(/\/sin-enviar$/);
  await expect(page.getByText('Por enviar (2)')).toBeVisible();
}

test('correcting what is Sin enviar changes what is sent, once, with no network', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('corregir', attemptTag(testInfo));
  await openUnsentList(page, church, (offline) => context.setOffline(offline));

  const offering = page.getByRole('listitem').filter({ hasText: `Ofrenda de la noche ${church.kind}` });
  await expect(offering.getByText('+$300.000')).toBeVisible();
  await offering.getByRole('button', { name: 'Corregir', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Corregir el registro' });
  await expect(form.getByLabel('Monto')).toHaveValue('300.000');
  await form.getByLabel('Monto').fill('');
  await form.getByLabel('Monto').pressSequentially('250000');
  await form.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(form).toHaveCount(0);

  await expect(offering.getByText('+$250.000')).toBeVisible();
  await expect(page.getByText('Por enviar (2)')).toBeVisible();
  const kept = await keptInBrowser(page);
  expect(kept).toContain('"amount":"250.000"');
  expect(kept).not.toContain('"amount":"300.000"');
  expect(await registered(church.churchId)).toEqual([]);

  await context.setOffline(false);
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await registered(church.churchId)).toEqual([
    { concept: 'Diezmo anónimo', amount: '50000.00' },
    { concept: `Ofrenda de la noche ${church.kind}`, amount: '250000.00' },
  ]);
});

test('deleting what is Sin enviar removes it from the device and it never reaches the book', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('borrar', attemptTag(testInfo));
  await openUnsentList(page, church, (offline) => context.setOffline(offline));

  const offering = page.getByRole('listitem').filter({ hasText: `Ofrenda de la noche ${church.kind}` });
  await offering.getByRole('button', { name: 'Borrar', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: '¿Borrar este registro?' });
  await sheet.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Por enviar (2)')).toBeVisible();

  await offering.getByRole('button', { name: 'Borrar', exact: true }).click();
  await sheet.getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Por enviar (1)')).toBeVisible();
  await expect(offering).toHaveCount(0);
  expect(await keptInBrowser(page)).not.toContain(`Ofrenda de la noche ${church.kind}`);

  await context.setOffline(false);
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await registered(church.churchId)).toEqual([{ concept: 'Diezmo anónimo', amount: '50000.00' }]);
  await page.reload();
  await expect(page.getByText('Nada sin enviar', { exact: true })).toBeVisible();
  expect(await registered(church.churchId)).toHaveLength(1);
});

test('what already reached the book still needs network to edit or reverse', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('ya-enviado', attemptTag(testInfo));
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  const concept = `Refrigerio inventado ${church.kind}`;
  await expect(page.getByRole('link', { name: `Editar ${concept}` }).filter({ visible: true }).first()).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(concept).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: `Editar ${concept}` })).toHaveCount(0);
  const row = page.getByRole('row').or(page.getByRole('listitem')).filter({ hasText: concept }).filter({ visible: true }).first();
  await expect(row.locator('[aria-disabled="true"][title="Necesita conexión"]')).toBeVisible();
});
