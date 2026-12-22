import { randomUUID } from 'node:crypto';
import { expect as base, test } from '@playwright/test';
import { createDb } from '../src/server/db';
import { getReconciliations, listLineItems, listMinistries, listMoneyAccounts, saveDistribution } from '../src/server/treasury';
import { goTo } from './navigation';
import { bar, keptInBrowser, owner, prepare, readyOffline, recordWithoutNetwork } from './offline-unsent';
import { openWithProposal } from './open-reconciliation';
import { attemptTag, signInAndAccept } from './own-church';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

const savedLines = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ concept: string; amount: string }[]>`
      SELECT l.concept, p.amount::text AS amount
      FROM distribution_lines l JOIN distribution_parts p ON p.line_id = l.id
      WHERE l.church_id = ${churchId}::uuid AND p.amount > 0 ORDER BY l.position`;
  });

const booked = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ total: string; lines: number }[]>`
      SELECT coalesce(sum(e.amount), 0)::text AS total, count(*)::int AS lines
      FROM entries e WHERE e.church_id = ${churchId}::uuid AND e.distribution_line_id IS NOT NULL`;
  });

const overwrittenLogs = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ part: string }[]>`
      SELECT after->>'part' AS part FROM audit_logs WHERE church_id = ${churchId}::uuid AND action = 'reconciliation.changeOverwritten'`;
  });

async function savedFromAnotherDevice(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const { open } = await getReconciliations(db, userId);
    const lineItemId = (await listLineItems(db, userId)).find((item) => item.name === 'Nómina')!.id;
    const ministryId = (await listMinistries(db, userId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    await saveDistribution(db, userId, {
      reconciliationId: open!.id,
      lines: [{ id: randomUUID(), lineItemId, concept: 'Desde el computador', ministryId, parts: [{ accountId, amount: '1.000' }] }],
    });
  } finally {
    await db.$disconnect();
  }
}

test('el reparto sin red: propuesta con diezmos Sin enviar, sobregiro, pisó un cambio, volver la red y cerrar', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('reparto', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(distribution).toContainText('Es el primer reparto: salen todos los rubros activos en cero.');
  await expect.poll(() => keptInBrowser(page)).toContain('"balances"');
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);

  await context.setOffline(true);
  await recordWithoutNetwork(page, { kind: 'Diezmo', amount: '50000' });
  await page.goto('/conciliacion');
  await expect(distribution).toContainText('Propuesto: 10 % de los diezmos ($50.000), truncado a miles.');
  await expect(distribution.getByText('Incluye $50.000 en diezmos sin enviar')).toBeVisible();
  const tithe = distribution.getByRole('group', { name: 'Diezmo de diezmos' });
  await expect(tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('5.000');
  const left = distribution.getByRole('region', { name: 'Lo que queda' });
  const cash = left.getByRole('listitem').filter({ hasText: 'Efectivo' });
  await expect(cash).toContainText('$7.000');
  await expect(distribution.getByText('Cuenta lo sin enviar de este dispositivo.')).toBeVisible();

  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('20000');
  await expect(cash).toContainText('Faltan $13.000');
  await expect(distribution.getByText('Guardado en este dispositivo · se envía al volver la red')).toBeVisible();
  await expect(distribution.getByText('Sin enviar').first()).toBeVisible();
  await expect(bar(page)).toHaveText('Sin conexión · 2 sin enviar');
  await expect(page.getByRole('button', { name: 'Cerrar conciliación' })).toBeDisabled();
  await expect.poll(() => savedLines(church.churchId)).toEqual([]);

  await page.goto('/conciliacion');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo')).toHaveValue('20.000');
  await expect(cash).toContainText('Faltan $13.000');

  await savedFromAnotherDevice(church.email);
  await context.setOffline(false);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText(/^El reparto que envió pisó uno hecho desde otro dispositivo a las /)).toBeVisible();
  await expect.poll(() => savedLines(church.churchId)).toEqual([
    { concept: '', amount: '5000.00' },
    { concept: 'Pastor Samuel Ortiz', amount: '20000.00' },
  ]);
  await expect.poll(() => overwrittenLogs(church.churchId)).toEqual([{ part: 'DISTRIBUTION' }]);

  await page.getByRole('checkbox', { name: /Ana Sinred/ }).check();
  await page.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
  await expect.poll(() => booked(church.churchId)).toEqual([{ total: '25000.00', lines: 2 }]);
});
