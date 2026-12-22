import { expect as base, test, type Page } from '@playwright/test';
import { showPart } from './count-page';
import { goTo } from './navigation';
import { bar, keptInBrowser, owner, prepare, readyOffline, recordWithoutNetwork } from './offline-unsent';
import { openWithProposal } from './open-reconciliation';
import { attemptTag, signInAndAccept } from './own-church';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

const reconciliationsOf = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    return tx.$queryRaw<{ status: string; counted: string | null; tithe: number }[]>`
      SELECT r.status::text AS status, r.counted_cash::text AS counted,
        (SELECT count(*)::int FROM entries e
          WHERE e.reconciliation_id = r.id AND e.type = 'INCOME' AND e.amount = 50000) AS tithe
      FROM reconciliations r WHERE r.church_id = ${churchId}::uuid`;
  });

const closedId = (churchId: string) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
    const [{ id }] = await tx.$queryRaw<{ id: string }[]>`SELECT r.id::text AS id FROM reconciliations r WHERE r.status = 'CLOSED'`;
    return id;
  });

const unsentMark = (page: Page, region: string) => page.getByRole('region', { name: region }).getByText('Sin enviar').first();

test('el domingo sin red: registrar, conciliar, volver la red y cerrar', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('domingo', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();
  await expect.poll(() => keptInBrowser(page)).toContain('"comparedFundId"');
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);

  await context.setOffline(true);
  await recordWithoutNetwork(page, { kind: 'Diezmo', amount: '50000' });

  await page.goto('/conciliacion');
  await expect(page.getByRole('heading', { name: 'Conciliación', level: 1 })).toBeVisible();
  await openWithProposal(page);
  await expect(unsentMark(page, 'Conciliación abierta')).toBeVisible();
  await expect(page.getByText('+$50.000 sin enviar')).toBeVisible();

  await showPart(page, 'Efectivo contado');
  const counted = page.getByRole('region', { name: 'Efectivo contado' });
  await counted.getByLabel('Billetes contados').pressSequentially('50000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(counted.getByText('Sin enviar').first()).toBeVisible();

  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('12000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByText('Sin enviar').first()).toBeVisible();

  await expect(bar(page)).toHaveText('Sin conexión · 4 sin enviar');
  await expect(page.getByRole('button', { name: 'Cerrar conciliación' })).toBeDisabled();
  await expect(page.getByText(/^Cerrar necesita conexión\. Lo anotado queda en este/)).toBeVisible();
  await expect.poll(() => reconciliationsOf(church.churchId)).toEqual([]);

  await context.setOffline(false);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText('+$50.000 sin enviar')).toHaveCount(0);
  await expect.poll(() => reconciliationsOf(church.churchId)).toEqual([{ status: 'OPEN', counted: '50000.00', tithe: 0 }]);

  await page.getByRole('checkbox', { name: /Ana Sinred/ }).check();
  const close = page.getByRole('button', { name: 'Cerrar conciliación' });
  await expect(close).toBeEnabled();
  await close.click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
  await expect.poll(() => reconciliationsOf(church.churchId)).toEqual([{ status: 'CLOSED', counted: '50000.00', tithe: 1 }]);

  await page.reload();
  await expect(page.getByRole('region', { name: 'Conciliaciones cerradas' })).toBeVisible();
  await expect.poll(() => keptInBrowser(page)).toContain('"movements"');
  const id = await closedId(church.churchId);
  await context.setOffline(true);
  await page.goto(`/conciliacion/${id}`);
  await expect(page.getByRole('heading', { name: /^Acta · /, level: 1 })).toBeVisible();
  await expect(page.getByText(/^Copia guardada de hoy, /)).toBeVisible();
});
