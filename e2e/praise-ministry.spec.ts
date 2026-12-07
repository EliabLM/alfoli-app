import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

test('the ministry of praise keeps its warning after a rename and cannot be deactivated or deleted', async ({
  page,
}, testInfo) => {
  // A church of its own: renaming the ministry would change what the other specs read.
  const church = registerChurch('alabanzas', 'Tesorera de Prueba', `${testInfo.project.name} ${testInfo.retry}`);
  await signInAndAccept(page, church);

  await goTo(page, 'Ministerios');
  const praise = page.getByRole('listitem').filter({ hasText: 'Alabanzas' });
  await expect(praise).toContainText('Se paga con el Diezmo de diezmos');
  await expect(praise.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);
  await expect(praise.getByRole('button', { name: 'Borrar' })).toHaveCount(0);

  const name = 'Música y adoración congregacional';
  await praise.getByRole('button', { name: 'Renombrar' }).click();
  await praise.getByLabel('Nuevo nombre').fill(name);
  await praise.getByRole('button', { name: 'Guardar' }).click();
  const renamed = page.getByRole('listitem').filter({ hasText: name });
  await expect(renamed).toContainText('Se paga con el Diezmo de diezmos');
  await expectNoSidewaysScroll(page);

  await goTo(page, 'Libro');
  const form = await openRecord(page, 'Gasto');
  await form.getByLabel('Monto').pressSequentially('10000');
  await pickFund(form, 'Ofrendas');
  await form.getByLabel('Ministerio').selectOption({ label: name });
  await form.getByLabel('Concepto').fill('Cuerdas de guitarra');
  await save(form, 'Gasto');
  await expect(entryLine(page, 'Cuerdas de guitarra')).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    `El ministerio «${name}» se paga con el Diezmo de diezmos y este gasto sale de «Ofrendas».`,
  );
});
