import { expect, test, type Page } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { createMember, setMemberClaim } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);
const app = createDb(process.env.DATABASE_URL_APP!);

test.afterAll(async () => {
  await Promise.all([owner.$disconnect(), app.$disconnect()]);
});

async function userIdOf(email: string): Promise<string> {
  return (await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } })).id;
}

async function turnOn(email: string): Promise<void> {
  const church = (await findChurchOfUser(owner, await userIdOf(email)))!;
  await flags.set(owner, { key: 'member-claim', enabled: true, churchId: church.id, operator: 'e2e' });
}

const rowOf = (page: Page, name: string) => page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: name });

const BADGE = 'Reclamo en trámite';
const BAND = /^Reclamo en trámite desde el \d{1,2} de \w+ de 20\d\d/;

test('the treasurer puts and clears the mark of a claim, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('reclamo', 'Ana Reclamo', attemptTag(testInfo));
  const name = `Rincon${attemptTag(testInfo)} Ortega`;
  await signInAndAccept(page, church);
  await createMember(app, await userIdOf(church.email), { name, type: 'FAMILY' });

  await goTo(page, 'Miembros');
  await rowOf(page, name).getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByRole('dialog', { name: 'Editar miembro' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: BADGE })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await turnOn(church.email);
  await page.reload();
  await rowOf(page, name).getByRole('button', { name: 'Editar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  await dialog.getByRole('checkbox', { name: BADGE }).check({ force: true });
  await expectNoSidewaysScroll(page);
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Cambios guardados/);
  await expect(rowOf(page, name)).toContainText(BADGE);
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText(BAND)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Quitar la marca: ya se resolvió' }).click();
  await expect(page.getByRole('status')).toContainText('Se quitó la marca. Queda en la bitácora.');
  await expect(page.getByText(BAND)).toHaveCount(0);

  await goTo(page, 'Miembros');
  await expect(rowOf(page, name)).not.toContainText(BADGE);

  await goTo(page, 'Bitácora');
  const main = page.getByRole('main');
  await expect(main.getByText('marcó un miembro con reclamo en trámite').filter({ visible: true }).first()).toBeVisible();
  await expect(main.getByText('quitó el reclamo en trámite de un miembro').filter({ visible: true }).first()).toBeVisible();
});

test('the pastor sees the mark and cannot change it', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('reclamopastor', 'Ana Reclamo', attemptTag(testInfo));
  const name = `Cruz${attemptTag(testInfo)} Mora`;
  await signInAndAccept(page, church);
  await turnOn(church.email);
  const userId = await userIdOf(church.email);
  const { id } = await createMember(app, userId, { name, type: 'FAMILY' });
  await setMemberClaim(app, userId, id, true);
  await enterAsNewPastor(page, church);

  await goTo(page, 'Miembros');
  await expect(rowOf(page, name)).toContainText(BADGE);
  await expect(page.getByRole('button', { name: /^Editar/ })).toHaveCount(0);

  await page.getByRole('link', { name }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText(BAND)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar la marca: ya se resolvió' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
