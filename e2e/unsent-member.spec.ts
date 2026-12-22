import { expect as base, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createMember } from '../src/server/treasury';
import { entryLine, openRecord, pickAccount, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { attemptTag } from './own-church';
import { bar, owner, prepare, readyOffline, signIn, type Church } from './offline-unsent';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

const saved = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    const members = await tx.$queryRaw<{ name: string; type: string }[]>`SELECT name, type::text AS type FROM members WHERE church_id = ${churchId}::uuid ORDER BY name`;
    const tithes = await tx.$queryRaw<{ member: string | null; amount: string }[]>`
      SELECT m.name AS member, e.amount::text AS amount FROM entries e LEFT JOIN members m ON m.id = e.member_id
      WHERE e.church_id = ${churchId}::uuid AND e.income_class = 'TITHE' ORDER BY e.amount`;
    return { members, tithes };
  });

async function startOffline(page: Page, kind: string, tag: string) {
  const church = await prepare(kind, tag);
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  return church;
}

async function titheOfNewMember(page: Page, typed: string, amount: string) {
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  const search = form.getByLabel('Miembro que diezma');
  await search.fill(typed);
  await form.getByRole('option', { name: new RegExp(`^Crear «`) }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo miembro' });
  await dialog.getByRole('button', { name: 'Crear miembro' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(form.getByText('Sin enviar', { exact: true })).toBeVisible();
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, 'Efectivo');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('status')).toHaveText(/Quedó sin enviar en este/);
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);
}

const tithesOf = (churchId: string) => async () => (await saved(churchId)).tithes.length;

test('sin red se crea un miembro y se le registra un diezmo, y al volver la red quedan en el servidor', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await startOffline(page, 'miembro-nuevo', attemptTag(testInfo));
  await context.setOffline(true);
  await page.reload();

  await titheOfNewMember(page, 'Ríos Patiño', '75000');

  await expect(bar(page)).toHaveText('Sin conexión · 2 sin enviar');
  await expect(entryLine(page, 'Ríos Patiño').first()).toBeVisible();
  await expect(entryLine(page, '$75.000').first()).toBeVisible();
  await page.reload();
  await expect(entryLine(page, 'Ríos Patiño').first()).toBeVisible();
  expect((await saved(church.churchId)).members).toEqual([]);

  await context.setOffline(false);

  await expect.poll(tithesOf(church.churchId), { timeout: 30_000 }).toBe(1);
  expect(await saved(church.churchId)).toEqual({ members: [{ name: 'Ríos Patiño', type: 'PERSON' }], tithes: [{ member: 'Ríos Patiño', amount: '75000.00' }] });
  await expect(bar(page)).toHaveCount(0);
});

test('si ya existía un miembro con ese nombre, con otras mayúsculas o tildes, no se crea otro y el diezmo queda en el existente', async ({ page, context }, testInfo) => {
  test.slow();
  const church: Church = await startOffline(page, 'miembro-existente', attemptTag(testInfo));
  await context.setOffline(true);
  await page.reload();
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
    await createMember(db, userId, { name: 'Familia Prueba Sinred', type: 'FAMILY' });
  } finally {
    await db.$disconnect();
  }

  await titheOfNewMember(page, 'FAMILIA prueba SÍNRED', '120000');
  await context.setOffline(false);

  await expect.poll(tithesOf(church.churchId), { timeout: 30_000 }).toBe(1);
  expect(await saved(church.churchId)).toEqual({ members: [{ name: 'Familia Prueba Sinred', type: 'FAMILY' }], tithes: [{ member: 'Familia Prueba Sinred', amount: '120000.00' }] });
  await expect(bar(page)).toHaveCount(0);
});
