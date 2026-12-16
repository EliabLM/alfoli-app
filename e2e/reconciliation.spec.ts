import { expect, test } from '@playwright/test';
import { fortnightOf, proposedTitle } from '../src/domain/reconciliation';
import { localDate } from '../src/domain/time';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { entryLine, isPhone, pickFund, save } from './ledger-page';
import { latestClosed } from './closed-list';
import { openWithProposal } from './open-reconciliation';

test('cerrar una conciliación: the treasurer opens it, marks who was present and closes it; its entries are no longer edited', async ({
  page,
}, testInfo) => {
  const church = registerChurch('Conciliación', 'Rosa Conciliación', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const concept = 'Ofrenda del culto del jueves';
  await signInAndAccept(page, church);

  await page.goto('/libro');
  await expect(page.getByRole('heading', { name: 'El libro está vacío' })).toBeVisible();
  await expect(page.getByText('Todavía no hay conciliaciones.')).toBeVisible();

  await page.getByRole('button', { name: 'Registrar un movimiento' }).click();
  const form = page.getByRole('dialog', { name: /^Registrar (movimiento|ingreso)$/ });
  await form.getByLabel('Monto').pressSequentially('250000');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  const row = entryLine(page, concept);
  await expect(row).toContainText('Pendiente');
  await expect(row.getByRole('link', { name: 'Editar' })).toBeVisible();

  await goTo(page, 'Conciliar');
  await expect(page.getByRole('heading', { name: 'Conciliación', exact: true })).toBeVisible();
  await openWithProposal(page);
  const title = proposedTitle(fortnightOf(localDate(new Date())));
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(open.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await open.getByRole('button', { name: /^Ofrendas en efectivo/ }).click();
  await expect(open.getByRole('list', { name: 'Ofrendas en efectivo' }).getByRole('listitem').filter({ hasText: concept })).toContainText('$250.000');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toHaveCount(0);

  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  let dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Falta marcar quiénes estuvieron presentes');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await expect(dialog).toContainText('El movimiento pendiente queda conciliado: ya no se edita ni se borra, solo se anula.');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toHaveCount(0);
  const minutes = latestClosed(page);
  await expect(minutes).toContainText(title);
  await expect(minutes).toContainText(isPhone(page) ? '1 movimiento' : 'Cerrada');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.goto('/libro');
  await expect(page.getByText(`Última conciliación: ${title}, cerrada el `)).toBeVisible();
  const reconciled = entryLine(page, concept);
  await expect(reconciled).toContainText('Conciliado');
  await expect(reconciled.getByRole('link', { name: 'Editar' })).toHaveCount(0);
});

test('en el celular, la confirmación de cerrar tapa el menú inferior', async ({ page }, testInfo) => {
  test.skip(!isPhone(page), 'el menú inferior es del celular');
  const church = registerChurch('Velo', 'Rosa Velo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await page.getByRole('region', { name: /conciliación abierta/i }).getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await expect(dialog).toBeVisible();

  const menu = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  const box = (await menu.boundingBox())!;
  const covered = await dialog.evaluate(
    (element, point) => element.parentElement!.contains(document.elementFromPoint(point.x, point.y)),
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );

  expect(covered).toBe(true);
});
