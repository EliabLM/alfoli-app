import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

async function churchIdOf(email: string): Promise<string> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return (await findChurchOfUser(owner, user.id))!.id;
}

function command(name: string, churchId: string, directory: string): string {
  return execFileSync('pnpm', ['-s', name, '--iglesia', churchId, '--por', 'e2e'], {
    env: { ...process.env, ALFOLI_WITHDRAWAL_DIR: directory },
    encoding: 'utf8',
  });
}

async function signIn(page: Page, church: ReturnType<typeof registerChurch>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

let scratch: string;

test.beforeEach(async () => {
  scratch = await mkdtemp(path.join(tmpdir(), 'alfoli-e2e-withdrawal-'));
});

test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

test.afterAll(async () => {
  await owner.$disconnect();
});

test('a church withdrawn from the console cannot sign in and is told when its data is deleted', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('retiro', 'Ana Retiro', attemptTag(testInfo));
  const churchId = await churchIdOf(church.email);
  await flags.set(owner, { key: 'church-withdrawal', enabled: true, churchId, operator: 'e2e' });
  const directory = path.join(scratch, 'retiros');

  expect(command('church:withdraw', churchId, directory)).toContain('quedó retirada');

  const [file] = await readdir(directory);
  expect(file).toMatch(new RegExp(`^${churchId}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
  expect((await stat(path.join(directory, file))).mode & 0o777).toBe(0o600);
  expect((await stat(directory)).mode & 0o777).toBe(0o700);

  await signIn(page, church);

  const notice = page.getByRole('alert').filter({ hasText: 'ya no usa Alfolí' });
  await expect(notice).toHaveText(new RegExp(`^${church.name} ya no usa Alfolí\\. Sus datos se borran el \\d{1,2} de \\w+ de \\d{4}\\.$`));
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Correo')).toHaveValue(church.email);
  await expectNoSidewaysScroll(page);
  await page.goto('/libro');
  await expect(page).toHaveURL(/\/login$/);
});

test('without the flag a withdrawn church lands on the screen that says it no longer uses Alfolí, and reactivated it enters again', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('retiro-sin-flag', 'Ana Retiro', attemptTag(testInfo));
  const churchId = await churchIdOf(church.email);
  const directory = path.join(scratch, 'retiros');
  command('church:withdraw', churchId, directory);

  await signIn(page, church);

  await expect(page.getByRole('heading', { name: `${church.name} ya no usa Alfolí` })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'ya no usa Alfolí' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  expect(command('church:reactivate', churchId, directory)).toContain('quedó activa otra vez');

  await page.context().clearCookies();
  await signInAndAccept(page, church);
});
