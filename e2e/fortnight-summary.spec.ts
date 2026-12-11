import { expect, test, type Page } from '@playwright/test';
import { countEnvelope, countOffering, addMember, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { isPhone } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 132: the summary of the fortnight in the count, and the tabs of the count on a phone. */

const MEMBER = 'Familia Ríos Prueba';

/** The opening balances, closed: what the summary carries as the previous balance. */
async function loadOpening(page: Page, treasurer: string) {
  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  const balances = open.getByRole('region', { name: 'Saldos iniciales' });
  const general = balances.getByRole('group', { name: 'General', exact: true });
  await general.getByLabel('Efectivo').pressSequentially('500000');
  await general.getByLabel('Nequi del tesorero').pressSequentially('100000');
  await balances.getByRole('group', { name: 'Diezmo de diezmos' }).getByLabel('Efectivo').pressSequentially('900000');
  await balances.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(balances.getByRole('status')).toHaveText('Guardado');

  await showPart(page, 'Plata real');
  const money = open.getByRole('region', { name: 'Plata real' });
  const cash = money.getByRole('group', { name: 'Efectivo' });
  // Only the money of the fund General: that of the Diezmo de diezmos is kept apart (issue 173).
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('500000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Cuadra');
  const transfer = money.getByRole('group', { name: 'Nequi del tesorero' });
  await transfer.getByLabel('Saldo de Nequi del tesorero').pressSequentially('100000');
  await transfer.getByRole('button', { name: 'Guardar' }).click();
  await expect(transfer.getByTestId('difference')).toHaveText('Cuadra');

  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();
}

async function expectSummary(page: Page, lines: { tithes: string; offerings: string; fortnight: string; previous: string; total: string }) {
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  await expect(summary.getByTestId('summary-tithes')).toHaveText(lines.tithes);
  await expect(summary.getByTestId('summary-offerings')).toHaveText(lines.offerings);
  await expect(summary.getByTestId('summary-fortnight')).toHaveText(lines.fortnight);
  await expect(summary.getByTestId('summary-previous')).toHaveText(lines.previous);
  await expect(summary.getByTestId('summary-total')).toHaveText(lines.total);
}

test('resumen de la quincena: sube con cada movimiento, trae el saldo anterior y el pastor lo ve', async ({ page, context }, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Resumen', 'Rosa Resumen', tag);
  await signInAndAccept(page, church);
  await addMember(page, MEMBER);
  await loadOpening(page, church.treasurer);

  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await showPart(page, 'Resumen');
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  // The Diezmo de diezmos is not part of it.
  await expectSummary(page, { tithes: '$0', offerings: '$0', fortnight: '$0', previous: '$600.000', total: '$600.000' });
  await expect(summary).toContainText('Como en la hoja. Se actualiza con cada movimiento.');
  await expect(summary).toContainText('Sobres y transferencias, anónimos incluidos');
  await expect(summary).toContainText('En efectivo y por transferencia');
  await expect(summary).toContainText('Fondo General al cargar los saldos iniciales');

  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, MEMBER, '120000');
  await countOffering(page.getByRole('region', { name: 'Ofrendas en efectivo' }), '40000');
  await showPart(page, 'Transferencias');
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await transfers.getByRole('radio', { name: 'Ofrenda', exact: true }).check({ force: true });
  await transfers.getByLabel('Monto').pressSequentially('25000');
  await transfers.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(transfers.getByTestId('transfers-offerings')).toHaveText('$25.000');

  await showPart(page, 'Resumen');
  const figures = { tithes: '$120.000', offerings: '$65.000', fortnight: '$185.000', previous: '$600.000', total: '$785.000' };
  await expectSummary(page, figures);
  await expectNoSidewaysScroll(page);
  await summary.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'resumen');

  if (isPhone(page)) {
    // One part at a time, with the line of the counted cash always at hand.
    const tabs = page.getByRole('tablist', { name: 'Partes del conteo' }).getByRole('tab');
    await expect(tabs).toHaveText(['Sobres', 'Ofrendas', 'Transferencias', 'Plata real', 'Efectivo contado', 'Resumen']);
    await expect(page.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true');
    await expect(envelopes).toBeHidden();
    await expect(transfers).toBeHidden();
    // What is not of the count stays below.
    await expect(page.getByRole('region', { name: 'Reparto y gastos' })).toBeVisible();

    const line = page.getByRole('button', { name: /^Efectivo contado: / });
    await line.click();
    await expect(page.getByRole('tab', { name: 'Efectivo contado' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('counted-cash-status')).toBeInViewport();
    await expect(summary).toBeHidden();
    await bothThemes(page, (file) => testInfo.outputPath(file), 'pestana-contado');

    // The arrows go from one tab to the next, and what was typed is not lost.
    await page.getByLabel('Billetes contados').pressSequentially('1000');
    await page.getByRole('tab', { name: 'Efectivo contado' }).press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Resumen' })).toBeFocused();
    await expect(summary).toBeVisible();
    await page.getByRole('tab', { name: 'Resumen' }).press('ArrowLeft');
    await expect(page.getByLabel('Billetes contados')).toHaveValue('1.000');

    // From far down a long part, the next one starts in sight.
    await showPart(page, 'Sobres');
    await page.getByRole('region', { name: 'Reparto y gastos' }).scrollIntoViewIfNeeded();
    await expect(line).toBeInViewport({ ratio: 1 });
    await showPart(page, 'Resumen');
    await expect(summary.getByTestId('summary-tithes')).toBeInViewport();
    await expectNoSidewaysScroll(page);
  } else {
    // Everything at once, the counted cash and the summary at the side.
    await expect(page.getByRole('tablist', { name: 'Partes del conteo' })).toBeHidden();
    await expect(envelopes).toBeVisible();
    await expect(transfers).toBeVisible();
    const side = await summary.boundingBox();
    const left = await envelopes.boundingBox();
    expect(side!.x).toBeGreaterThan(left!.x + left!.width);
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.reload();
    await expect(summary.getByTestId('summary-total')).toBeInViewport();
    await bothThemes(page, (file) => testInfo.outputPath(file), 'conteo-escritorio');
  }

  const pastor = { email: `pastor-${tag.replace(/\W+/g, '-')}@ejemplo.test`, password: 'clave-del-pastor-1' };
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(pastor.email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const link = await page.getByRole('dialog', { name: 'Invitación lista' }).getByLabel('Enlace de la invitación').inputValue();
  await context.clearCookies();
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Elena Pastora Ejemplo');
  await page.getByLabel('Cree una clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name, exact: true })).toBeVisible();
  // goTo looks at the menu as it is: wait for it after signing in.
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Actas', exact: true })).toBeVisible();
  await goTo(page, 'Actas');
  await showPart(page, 'Resumen');
  await expectSummary(page, figures);
  await expect(summary.getByRole('button')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
