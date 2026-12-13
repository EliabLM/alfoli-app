import { expect, test, type Page } from '@playwright/test';
import { followingFortnight } from '../src/domain/reconciliation';
import { createDb } from '../src/server/db';
import { closeReconciliation, openReconciliation } from '../src/server/treasury';
import { closedList } from './closed-list';
import { expectNoSidewaysScroll } from './layout';
import { isPhone } from './ledger-page';
import { enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

async function holdMeetings(email: string, count: number) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    for (let fortnight = '2025-01-15', held = 0; held < count; fortnight = followingFortnight(fortnight), held += 1) {
      const dayAfter = new Date(Date.parse(fortnight) + 86_400_000 + 20 * 3_600_000);
      const { id } = await openReconciliation(db, userId, dayAfter);
      await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
    }
    await openReconciliation(db, userId);
  } finally {
    await db.$disconnect();
  }
}

async function chooseDates(page: Page, dates: { from?: string; to?: string }) {
  const phone = isPhone(page);
  await closedList(page)
    .getByRole('button', { name: phone ? /^Filtrar($|,)/ : /^Fechas($|:)/ })
    .click();
  const panel = page.getByRole('dialog', { name: phone ? 'Filtrar conciliaciones' : 'Fechas' });
  if (dates.from) await panel.getByLabel('Desde').fill(dates.from);
  if (dates.to) await panel.getByLabel('Hasta').fill(dates.to);
  if (phone) await panel.getByRole('button', { name: /^Ver / }).click();
  else await page.keyboard.press('Escape');
}

test('the closed reconciliations come 30 at a time and are filtered by their fortnight', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Actas', 'Rosa Actas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await holdMeetings(church.email, 36);
  await signInAndAccept(page, church);
  await page.goto('/conciliacion');
  const closed = closedList(page);
  const minutes = closed.getByRole('link', { name: /^Ver acta/ });
  const open = page.getByRole('region', { name: /conciliación abierta/i });

  await expect(minutes).toHaveCount(30);
  await expect(closed.getByText('30 de 36 conciliaciones')).toBeVisible();

  await chooseDates(page, { from: '2025-02-01' });
  await expect(page).toHaveURL(/\/conciliacion\?desde=2025-02-01$/);
  await expect(closed.getByText('30 de 34 conciliaciones').first()).toBeVisible();

  await page.reload();
  await expect(closed.getByRole('button', { name: 'Quitar el filtro Desde 1 feb 2025' })).toBeVisible();
  await expect(minutes).toHaveCount(30);
  await closed.getByRole('button', { name: 'Cargar más' }).click();
  await expect(closed.getByText('34 conciliaciones con estos filtros.')).toBeVisible();
  await expect(minutes).toHaveCount(34);
  await expect(minutes.last()).toContainText('Quincena del 15 de febrero');

  await chooseDates(page, { to: '2025-03-31' });
  await expect(page).toHaveURL(/\?desde=2025-02-01&hasta=2025-03-31$/);
  await expect(minutes).toHaveCount(4);
  await expect(open).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('actas-filtradas.png'), fullPage: true });

  await page.goto('/conciliacion?desde=2020-01-01&hasta=2020-12-31');
  await expect(closed.getByText('Ninguna conciliación cerrada coincide con las fechas.')).toBeVisible();
  await expect(open).toBeVisible();
  await closed.getByRole('button', { name: 'Quitar filtros' }).last().click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await expect(closed.getByText('30 de 36 conciliaciones')).toBeVisible();

  await page.goto('/');
  await enterAsNewPastor(page, church);
  await page.goto('/conciliacion?desde=2025-02-01&hasta=2025-03-31');
  await expect(minutes).toHaveCount(4);
  await expect(open.getByRole('button', { name: 'Cerrar conciliación' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
