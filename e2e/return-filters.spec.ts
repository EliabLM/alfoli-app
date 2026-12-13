import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import {
  closeReconciliation,
  createFund,
  inChurchOf,
  listFunds,
  listMinistries,
  listMoneyAccounts,
  openReconciliation,
  recordIncome,
} from '../src/server/treasury';
import { entryLine } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

type Db = ReturnType<typeof createDb>;

async function withUser<T>(email: string, work: (db: Db, userId: string) => Promise<T>) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await work(db, id);
  } finally {
    await db.$disconnect();
  }
}

async function reconcile(db: Db, userId: string) {
  const { id: reconciliationId } = await openReconciliation(db, userId);
  await closeReconciliation(db, userId, { reconciliationId, attendeeIds: [userId] });
}

async function seedBook(email: string) {
  return withUser(email, async (db, userId) => {
    const general = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!;
    const [account] = await listMoneyAccounts(db, userId);
    const offering = (date: string, concept: string) =>
      recordIncome(db, userId, { date, concept, amount: '50.000', fundId: general.id, incomeClass: 'OFFERING', accountId: account.id });
    await offering('2026-12-04', 'Ofrenda conciliada');
    await reconcile(db, userId);
    await offering('2026-12-05', 'Ofrenda pendiente');
  });
}

async function seedFund(email: string) {
  return withUser(email, async (db, userId) => {
    const fund = await createFund(db, userId, { name: 'Protemplo inventado' });
    const [account] = await listMoneyAccounts(db, userId);
    const [ministry] = await listMinistries(db, userId, { activeOnly: true });
    const oldExpense = (date: string, concept: string) =>
      inChurchOf(db, userId, ({ tx, churchId }) =>
        tx.entry.create({
          data: {
            id: randomUUID(),
            churchId,
            type: 'EXPENSE',
            date: new Date(date),
            concept,
            amount: '20000.00',
            fundId: fund.id,
            accountId: account.id,
            ministryId: ministry.id,
            recordedBy: userId,
          },
        }),
      );
    await oldExpense('2026-12-04', 'Gasto viejo conciliado');
    await reconcile(db, userId);
    await oldExpense('2026-12-05', 'Gasto viejo pendiente');
    return fund.id;
  });
}

async function fresh(page: Page, kind: string, tag: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, tag);
  await signInAndAccept(page, church);
  return church.email;
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const form = (page: Page) => page.getByRole('form', { name: 'Editar movimiento' });

async function editAndComeBack(page: Page, open: () => Promise<void>, table: string, concept: string) {
  await open();
  await expect(heading(page, 'Editar movimiento')).toBeVisible();
  await button(page, 'Cancelar').click();
  await expect(page).toHaveURL(table);

  await open();
  await form(page).getByLabel('Monto').fill('');
  await button(page, 'Guardar cambios').click();
  await expect(page.getByText('Escriba un monto mayor que cero.')).toBeVisible();
  await form(page).getByLabel('Monto').pressSequentially('21000');
  await form(page).getByLabel('Concepto').fill(`${concept} corregido`);
  await button(page, 'Guardar cambios').click();
  await expect(page).toHaveURL(table);
}

async function reverseAndComeBack(page: Page, open: () => Promise<void>, table: string) {
  await open();
  await expect(heading(page, 'Anular movimiento')).toBeVisible();
  await button(page, 'Cancelar').click();
  await expect(page).toHaveURL(table);

  await open();
  await button(page, 'Anular movimiento').click();
  await expect(page.getByText('Escriba el motivo de la anulación.')).toBeVisible();
  await page.getByLabel('Motivo').fill('Se registró dos veces.');
  await button(page, 'Anular movimiento').click();
  await expect(page).toHaveURL(table);
}

test('desde el Libro filtrado, editar y anular vuelven con los mismos filtros', async ({ page }, testInfo) => {
  test.slow();
  const email = await fresh(page, 'VuelveLibro', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await seedBook(email);
  const table = '/libro?desde=2026-12-01&hasta=2026-12-31&tipo=ofrenda';
  await page.goto(table);

  const link = (action: 'Editar' | 'Anular', concept: string) => () =>
    entryLine(page, concept).getByRole('link', { name: `${action} ${concept}` }).click();

  await editAndComeBack(page, link('Editar', 'Ofrenda pendiente'), table, 'Ofrenda pendiente');
  await expect(entryLine(page, 'Ofrenda pendiente corregido')).toContainText('$21.000');

  await reverseAndComeBack(page, link('Anular', 'Ofrenda conciliada'), table);
});

test('desde el Libro del fondo filtrado, editar y anular vuelven con los mismos filtros', async ({ page }, testInfo) => {
  test.slow();
  const email = await fresh(page, 'VuelveFondo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const fundId = await seedFund(email);
  const table = `/fondos/${fundId}?desde=2026-12-01&hasta=2026-12-31&sentido=sale`;
  await page.goto(table);

  const link = (action: 'Editar' | 'Anular', concept: string) => () =>
    page
      .getByRole('region', { name: 'Movimientos' })
      .getByRole('listitem', { name: concept, exact: true })
      .getByRole('link', { name: action })
      .click();

  await editAndComeBack(page, link('Editar', 'Gasto viejo pendiente'), table, 'Gasto viejo pendiente');
  await expect(page.getByRole('listitem', { name: 'Gasto viejo pendiente corregido' })).toContainText('$21.000');

  await reverseAndComeBack(page, link('Anular', 'Gasto viejo conciliado'), table);
});

test('abrir editar directo, sin filtros o con un regreso ajeno, vuelve a la tabla sin filtros', async ({ page }, testInfo) => {
  const email = await fresh(page, 'VuelveDirecto', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await seedBook(email);
  await page.goto('/libro');
  const edit = entryLine(page, 'Ofrenda pendiente').getByRole('link', { name: 'Editar Ofrenda pendiente' });
  const address = await edit.getAttribute('href');
  const direct = address!.split('?')[0];

  for (const query of ['', '?desde=ayer&fondo=https://otro.test&volver=//otro.test']) {
    await page.goto(`${direct}${query}`);
    await button(page, 'Cancelar').click();
    await expect(page).toHaveURL('/libro');
  }
});
