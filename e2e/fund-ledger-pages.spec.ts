import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createFund, inChurchOf } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { isPhone } from './ledger-page';
import { sendLosingTheResponse } from './lost-response';
import { registerChurch, signInAndAccept } from './own-church';

const TOTAL = 40;
const name = (index: number) => `Salida inventada ${String(index).padStart(2, '0')}`;
const day = (index: number) => new Date(Date.UTC(2026, 0, index * 3));

async function seed(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const fund = await createFund(db, userId, { name: 'Protemplo inventado' });
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.fundEntry.createMany({
        data: Array.from({ length: TOTAL + 1 }, (_, index) => ({
          id: randomUUID(),
          churchId,
          fundId: fund.id,
          type: index === 0 ? ('OPENING_BALANCE' as const) : ('OUTFLOW' as const),
          date: day(index),
          concept: index === 0 ? 'Saldo inicial' : name(index),
          amount: index === 0 ? '900000.00' : '1000.00',
          recordedBy: userId,
        })),
      }),
    );
    return fund.id;
  } finally {
    await db.$disconnect();
  }
}

const list = (page: Page) => page.getByRole('region', { name: 'Movimientos' });
const rows = (page: Page) => list(page).getByRole('listitem');
const movement = (page: Page, concept: string) => list(page).getByRole('listitem', { name: concept, exact: true });
const note = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
const more = (page: Page) => page.getByRole('button', { name: 'Cargar más' });
const form = (page: Page) => page.getByRole('form', { name: 'Registrar salida' });

async function openSheet(page: Page) {
  if (!isPhone(page)) return null;
  await page.getByRole('button', { name: /^Filtrar/ }).click();
  return page.getByRole('dialog', { name: 'Filtrar el libro del fondo' });
}

async function chooseSide(page: Page, side: 'Entra' | 'Sale') {
  const sheet = await openSheet(page);
  const place = sheet ?? page.getByRole('group', { name: 'Filtros del libro del fondo' });
  await place.getByRole('button', { name: side, exact: true }).click();
  if (sheet) await sheet.getByRole('button', { name: /^(Ver |Sin resultados)/ }).click();
}

async function chooseDates(page: Page, from: string, to: string) {
  const sheet = await openSheet(page);
  if (!sheet) await page.getByRole('group', { name: 'Filtros del libro del fondo' }).getByRole('button', { name: /^Fechas/ }).click();
  const place = sheet ?? page.getByRole('dialog', { name: 'Fechas' });
  await place.getByLabel('Desde').fill(from);
  await place.getByLabel('Hasta').fill(to);
  if (sheet) await sheet.getByRole('button', { name: /^(Ver |Sin resultados)/ }).click();
  else await page.keyboard.press('Escape');
}

async function fresh(page: Page, kind: string, tag: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, tag);
  await signInAndAccept(page, church);
  return seed(church.email);
}

test('libro del fondo por páginas: filtrar, recargar y cargar más, sin cambiar ningún saldo', async ({ page }, testInfo) => {
  test.slow();
  const fundId = await fresh(page, 'FondoPaginas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);

  await page.goto(`/fondos/${fundId}`);
  await expect(rows(page)).toHaveCount(30);
  await expect(note(page, '30 de 41 movimientos')).toBeVisible();
  await expect(movement(page, name(10))).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await more(page).click();
  await expect(rows(page)).toHaveCount(41);
  await expect(note(page, '41 movimientos. No hay más.')).toBeVisible();
  await expect(movement(page, name(3))).toContainText('Saldo $897.000');
  await expect(movement(page, 'Saldo inicial')).toBeVisible();

  await chooseSide(page, 'Sale');
  await expect(page).toHaveURL(/\?sentido=sale$/);
  await expect(note(page, '30 de 40 movimientos')).toBeVisible();

  await chooseDates(page, '2026-01-01', '2026-01-31');
  await expect(page).toHaveURL(/desde=2026-01-01&hasta=2026-01-31&sentido=sale$/);
  await expect(rows(page)).toHaveCount(10);
  await expect(movement(page, name(3))).toContainText('Saldo $897.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('fondo-filtrado.png') });

  await page.reload();
  await expect(rows(page)).toHaveCount(10);
  await expect(note(page, '10 movimientos con estos filtros.')).toBeVisible();

  await chooseSide(page, 'Entra');
  await chooseSide(page, 'Sale');
  await expect(note(page, 'Ningún movimiento del fondo coincide con los filtros.')).toBeVisible();

  await page.getByRole('button', { name: 'Quitar filtros' }).first().click();
  await expect(rows(page)).toHaveCount(30);
  await expect(page).toHaveURL(new RegExp(`/fondos/${fundId}$`));

  await chooseSide(page, 'Sale');
  await more(page).click();
  await expect(rows(page)).toHaveCount(40);
  await form(page).getByLabel('Concepto').fill('Salida recién anotada');
  await form(page).getByLabel('Monto').fill('5000');
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();
  await expect(movement(page, 'Salida recién anotada')).toContainText('Saldo $855.000');
  await expect(rows(page)).toHaveCount(40);
  await expect(note(page, '40 de 41 movimientos')).toBeVisible();
});

test('repetir una salida sin respuesta con filtros puestos no la registra dos veces', async ({ page }, testInfo) => {
  const fundId = await fresh(page, 'FondoRepite', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await page.goto(`/fondos/${fundId}?sentido=sale`);
  await expect(rows(page)).toHaveCount(30);

  await form(page).getByLabel('Concepto').fill('Salida repetida');
  await form(page).getByLabel('Monto').fill('5000');
  await sendLosingTheResponse(page, form(page), 'Registrar salida');
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();

  await expect(form(page).getByLabel('Concepto')).toHaveValue('');
  await expect(movement(page, 'Salida repetida')).toHaveCount(1);
  await expect(note(page, '30 de 41 movimientos')).toBeVisible();
  await expect(page).toHaveURL(/\?sentido=sale$/);
});
