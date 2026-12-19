import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { TEST_CHURCH } from '../../e2e/fixtures';
import { VERIFY_PORT } from './guard';

export type Role = 'treasurer' | 'pastor';

export type BrowserOptions = { baseURL?: string; church?: typeof TEST_CHURCH };

export const SIZES = { laptop: { width: 1366, height: 900 }, celular: { width: 390, height: 844 } } as const;

export function verifyUrl(port: number = VERIFY_PORT, env: Record<string, string | undefined> = process.env): string {
  void env;
  return `http://127.0.0.1:${port}`;
}

export function captureFileName(screen: string, size: keyof typeof SIZES): string {
  void screen;
  void size;
  return '';
}

export function evidenceDirectory(env: Record<string, string | undefined> = process.env): string {
  void env;
  return '';
}

export async function signInAs(page: Page, role: Role, options: BrowserOptions = {}): Promise<void> {
  const church = options.church ?? TEST_CHURCH;
  const { email, password } = church[role];
  await page.goto(new URL('/login', options.baseURL ?? verifyUrl()).toString());
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Clave').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('heading', { name: church.name }).waitFor();
}

export async function captureBoth(page: Page, directory: string, name: string): Promise<string[]> {
  mkdirSync(directory, { recursive: true });
  const original = page.viewportSize();
  const files: string[] = [];
  try {
    for (const [size, viewport] of Object.entries(SIZES)) {
      await page.setViewportSize(viewport);
      const file = join(directory, `${name}-${size}.png`);
      await page.screenshot({ path: file, fullPage: true, scale: 'css' });
      files.push(file);
    }
  } finally {
    if (original) await page.setViewportSize(original);
  }
  return files;
}

export type Session = { browser: Browser; context: BrowserContext; page: Page; close: () => Promise<void> };

export async function openSession(role: Role, options: BrowserOptions & { headless?: boolean } = {}): Promise<Session> {
  const browser = await chromium.launch({ headless: options.headless ?? true });
  try {
    const context = await browser.newContext({ locale: 'es-CO', timezoneId: 'America/Bogota', viewport: SIZES.laptop });
    const page = await context.newPage();
    await signInAs(page, role, options);
    return { browser, context, page, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
