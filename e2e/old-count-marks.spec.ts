import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { enterChurch } from '../src/server/tenancy';
import { findChurchOfUser } from '../src/server/churches';
import { listFunds, listMoneyAccounts, openReconciliation, recordIncome } from '../src/server/treasury';
import { latestClosed } from './closed-list';
import { showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

async function countAsBefore(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const { id: churchId } = (await findChurchOfUser(db, userId))!;
    const { id: reconciliationId, fortnight } = await openReconciliation(db, userId);
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accounts = await listMoneyAccounts(db, userId);
    const accountId = (kind: 'CASH' | 'REGULAR') => accounts.find((account) => account.kind === kind)!.id;
    const common = { date: fortnight, fundId };
    const loose = await recordIncome(db, userId, { ...common, concept: 'Ofrenda suelta', amount: '300.000', incomeClass: 'OFFERING', accountId: accountId('CASH') });
    const transfer = await recordIncome(db, userId, { ...common, concept: '', amount: '95.000', incomeClass: 'TITHE', accountId: accountId('REGULAR'), anonymous: true });
    await db.$transaction(async (tx) => {
      await enterChurch(tx, churchId);
      await tx.entry.update({ where: { id: loose.id }, data: { looseCashOfId: reconciliationId } });
      await tx.entry.update({ where: { id: transfer.id }, data: { countedTransferOfId: reconciliationId } });
    });
  } finally {
    await db.$disconnect();
  }
}

const book = (page: Page) => page.getByRole('region', { name: 'Lo que trae el libro' });

test('lo que se anotó en un conteo antiguo sigue en el bloque, en el acta y en la impresión (issue 335)', async ({ page }, testInfo) => {
  const church = registerChurch('Marcas', 'Rosa Marcas', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await countAsBefore(church.email);

  await goTo(page, 'Conciliar');
  for (const [name, line, amount] of [
    ['Ofrendas en efectivo', 'Ofrenda suelta', '$300.000'],
    ['Diezmos en transferencia', 'Diezmo anónimo', '$95.000'],
  ]) {
    await book(page).getByRole('button', { name: new RegExp(`^${name}`) }).click();
    const lines = book(page).getByRole('list', { name }).getByRole('listitem');
    await expect(lines).toHaveCount(1);
    await expect(lines).toContainText(line);
    await expect(lines).toContainText(amount);
  }
  await showPart(page, 'Efectivo contado');
  await expect(page.getByTestId('cash-breakdown')).toContainText('Ofrendas en efectivo$300.000');
  await expectNoSidewaysScroll(page);

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);

  await latestClosed(page).getByRole('link', { name: /^Ver acta/ }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('region', { name: 'Ofrendas', exact: true }).getByRole('listitem')).toContainText(['Ofrenda suelta']);
  await expect(main.getByRole('region', { name: 'Diezmos', exact: true }).getByTestId('block-head')).toContainText('$95.000');

  await page.emulateMedia({ media: 'print' });
  const sheet = page.getByRole('article', { name: 'Hoja de impresión' });
  await expect(sheet.getByRole('region', { name: 'Ofrendas', exact: true })).toContainText('Ofrenda suelta');
  await expect(sheet.getByRole('region', { name: 'Ofrendas', exact: true })).toContainText('$300.000');
  await expect(sheet.getByRole('region', { name: 'Diezmos', exact: true })).toContainText('$95.000');
});
