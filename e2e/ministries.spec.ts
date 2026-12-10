import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

test('a new church only has Administración, and Alabanzas is one more ministry', async ({ page }, testInfo) => {
  // A church of its own: the other specs add ministries to the shared one.
  const church = registerChurch('ministerios', 'Tesorera de Prueba', `${testInfo.project.name} ${testInfo.retry}`);
  await signInAndAccept(page, church);

  await goTo(page, 'Ministerios');
  const administration = page.getByRole('listitem').filter({ hasText: 'Administración' });
  const praise = page.getByRole('listitem').filter({ hasText: 'Alabanzas' });
  await expect(administration.getByRole('button', { name: 'Renombrar' })).toBeVisible();
  await expect(administration.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);
  await expect(administration.getByRole('button', { name: 'Borrar' })).toHaveCount(0);
  await expect(praise).toHaveCount(0);

  await page.getByLabel('Nombre del ministerio nuevo').fill('Alabanzas');
  await page.getByRole('button', { name: 'Crear ministerio' }).click();
  await expect(praise).toBeVisible();
  await expect(praise).not.toContainText('Diezmo de diezmos');
  await expectNoSidewaysScroll(page);

  await praise.getByRole('button', { name: 'Desactivar' }).click();
  await expect(praise).toContainText('Inactivo');
  await praise.getByRole('button', { name: 'Activar' }).click();
  await expect(praise).not.toContainText('Inactivo');

  page.once('dialog', (dialog) => dialog.accept());
  await praise.getByRole('button', { name: 'Borrar' }).click();
  await expect(praise).toHaveCount(0);
});
