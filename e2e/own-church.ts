import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { inChurchOf } from '../src/server/treasury';
import { TEST_CHURCH } from './fixtures';
import { goTo, signOut } from './navigation';

/**
 * A church of its own for a spec that closes a reconciliation: closing takes
 * every pending entry of the church, so each project (laptop, celular) and
 * each retry registers one with the onboarding script and the other specs keep
 * their pending entries.
 */
export function registerChurch(kind: string, treasurer: string, tag: string) {
  const { password } = TEST_CHURCH.treasurer;
  const church = {
    name: `Iglesia ${kind} ${tag}`,
    email: `tesorero-${`${kind}-${tag}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\W+/g, '-')}@ejemplo.test`,
    password,
    treasurer,
  };
  execFileSync(
    'pnpm',
    ['-s', 'church:create', '--iglesia', church.name, '--nombre', church.treasurer, '--correo', church.email],
    { env: { ...process.env, TREASURER_PASSWORD: password }, stdio: 'inherit' },
  );
  return church;
}

export async function signInAndAccept(page: Page, church: ReturnType<typeof registerChurch>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.getByLabel(/la iglesia es la responsable/i).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
}

/** Adds «Nequi del pastor» to the church, as the catalog of accounts will (issue 160). */
export async function addPastorNequi(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.moneyAccount.create({ data: { id: randomUUID(), churchId, name: 'Nequi del pastor' } }),
    );
  } finally {
    await db.$disconnect();
  }
}

/** The treasurer invites a pastor from Equipo, signs out, and the pastor accepts with a clave. */
export async function enterAsNewPastor(page: Page, church: ReturnType<typeof registerChurch>) {
  const email = `pastor-de-${church.email}`;
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitación lista' });
  const link = await ready.getByLabel('Enlace de la invitación').inputValue();
  await ready.getByRole('button', { name: 'Listo' }).click();
  await signOut(page);
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Samuel Ortiz');
  await page.getByLabel('Cree una clave').fill('clave-del-pastor-1');
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByText('Samuel Ortiz · Pastor')).toBeVisible();
}
