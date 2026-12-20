import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { captureBoth, openSession, SIZES, signInAs, verifyUrl } from '../scripts/verify/browser';
import { seedTestChurch } from '../scripts/verify/seed';
import { attemptTag } from './own-church';

const pngWidth = (file: string) => readFileSync(file).readUInt32BE(16);

test('the helper signs in as the treasurer and as the pastor and captures at both sizes', async ({ page, baseURL }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const church = {
    name: `Iglesia Ayudante ${tag}`,
    treasurer: { name: 'Marta Ayudante', email: `tesorero-ayudante-${tag}@ejemplo.test`, password: 'clave-segura-123' },
    pastor: { name: `Pablo Ayudante ${tag}`, email: `pastor-ayudante-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' },
  };
  await seedTestChurch(process.env.DATABASE_URL_APP!, { withPastor: true, church });
  const directory = mkdtempSync(join(tmpdir(), 'verify-helper-'));

  try {
    await signInAs(page, 'treasurer', { baseURL, church });
    await expect(page.getByRole('main').getByText(`${church.treasurer.name} · Tesorero`)).toBeVisible();
    const before = page.viewportSize();
    const files = await captureBoth(page, directory, 'inicio');
    expect(files.map((file) => file.slice(directory.length + 1))).toEqual(['inicio-laptop-1366.png', 'inicio-celular-390.png']);
    expect(files.map(pngWidth)).toEqual([SIZES.laptop.width, SIZES.celular.width]);
    expect(page.viewportSize()).toEqual(before);

    await page.context().clearCookies();
    await signInAs(page, 'pastor', { baseURL, church });
    await expect(page.getByText(`${church.pastor.name} · Pastor`)).toBeVisible();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a session of its own opens already signed in and closes without leaving a browser', async ({ baseURL }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const church = {
    name: `Iglesia Sesión ${tag}`,
    treasurer: { name: 'Marta Sesion', email: `tesorero-sesion-${tag}@ejemplo.test`, password: 'clave-segura-123' },
    pastor: { name: 'Pablo Sesion', email: `pastor-sesion-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' },
  };
  await seedTestChurch(process.env.DATABASE_URL_APP!, { withPastor: true, church });

  const session = await openSession('treasurer', { baseURL, church });
  try {
    await expect(session.page.getByRole('heading', { name: church.name })).toBeVisible();
  } finally {
    await session.close();
  }
  expect(session.browser.isConnected()).toBe(false);
});

test('the address of the verification server is the fixed port of Alfolí', () => {
  expect(verifyUrl()).toBe('http://127.0.0.1:3201');
  expect(verifyUrl(4000)).toBe('http://127.0.0.1:4000');
});
