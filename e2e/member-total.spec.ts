import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { closeReconciliation, createMember, listFunds, listMoneyAccounts, openReconciliation, recordIncome, reverseEntry } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

async function seedMembers(email: string, tag: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const give = (memberId: string, incomeClass: 'TITHE' | 'OFFERING', amount: string, date: string) =>
      recordIncome(db, userId, { date, concept: '', amount, fundId, incomeClass, accountId, memberId });
    const names = { both: `Total${tag} Ruiz`, reversed: `Anulado${tag} Soto`, nothing: `Nada${tag} Lara` };
    const both = await createMember(db, userId, { name: names.both, type: 'PERSON' });
    const reversed = await createMember(db, userId, { name: names.reversed, type: 'FAMILY' });
    await createMember(db, userId, { name: names.nothing, type: 'PERSON' });
    await give(both.id, 'TITHE', '150.000', '2026-11-15');
    await give(both.id, 'TITHE', '200.000', '2026-12-06');
    await give(both.id, 'OFFERING', '35.500', '2026-12-06');
    await give(reversed.id, 'TITHE', '80.000', '2026-11-22');
    const mistaken = await give(reversed.id, 'OFFERING', '500.000', '2026-12-06');
    const { id: reconciliationId } = await openReconciliation(db, userId, new Date('2026-12-08T20:00:00Z'));
    await closeReconciliation(db, userId, { reconciliationId, attendeeIds: [userId] });
    await reverseEntry(db, userId, mistaken.id, { reason: 'Se anotó dos veces.' }, new Date('2026-12-07T15:00:00Z'));
    return names;
  } finally {
    await db.$disconnect();
  }
}

const rowOf = (page: Page, name: string) => page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: name }).filter({ visible: true });

async function expectTotals(page: Page, names: Awaited<ReturnType<typeof seedMembers>>) {
  await page.goto('/miembros');
  await expect(rowOf(page, names.both)).toContainText('$385.500');
  await expect(rowOf(page, names.reversed)).toContainText('$80.000');
  await expect(rowOf(page, names.reversed)).not.toContainText('$580.000');
  await expect(rowOf(page, names.nothing)).toContainText('—');
}

test('the list shows the total of each member, net of what was reversed, to the treasurer and the pastor', async ({ page }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const church = registerChurch('Total', 'Rosa Total', `${tag} ${Date.now()}`);
  const names = await seedMembers(church.email, tag);
  await signInAndAccept(page, church);

  await expectTotals(page, names);
  if (testInfo.project.name === 'laptop') {
    await expect(page.getByRole('columnheader', { name: 'Total' })).toBeVisible();
  }
  await page.screenshot({ path: testInfo.outputPath('total-tesorero.png'), fullPage: true });

  await enterAsNewPastor(page, church);
  await expectTotals(page, names);
  await page.screenshot({ path: testInfo.outputPath('total-pastor.png'), fullPage: true });
});

test.describe('at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('the card shows the total without sideways scroll', async ({ page }, testInfo) => {
    test.slow();
    const tag = attemptTag(testInfo);
    const church = registerChurch('TotalAngosto', 'Rosa Angosta', `${tag} ${Date.now()}`);
    const names = await seedMembers(church.email, tag);
    await signInAndAccept(page, church);

    await expectTotals(page, names);
    await expectNoSidewaysScroll(page);
    await page.screenshot({ path: testInfo.outputPath('total-tesorero-360.png'), fullPage: true });

    await enterAsNewPastor(page, church);
    await expectTotals(page, names);
    await expectNoSidewaysScroll(page);
    await page.screenshot({ path: testInfo.outputPath('total-pastor-360.png'), fullPage: true });
  });
});
