import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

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
