import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { TEST_CHURCH } from '../../e2e/fixtures';
import { VERIFY_PORT } from './guard';

export type Role = 'treasurer' | 'pastor';

export type BrowserOptions = { baseURL?: string; church?: typeof TEST_CHURCH };

export const SIZES = { laptop: { width: 1366, height: 900 }, celular: { width: 390, height: 844 } } as const;

export function verifyUrl(port: number = VERIFY_PORT, env: Record<string, string | undefined> = process.env): string {
  return env.VERIFY_BASE_URL && port === VERIFY_PORT ? env.VERIFY_BASE_URL : `http://127.0.0.1:${port}`;
}

const SLOW_ROUTE_TIMEOUT_MS = 180_000;

const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';

const SCREEN_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function captureFileName(screen: string, size: keyof typeof SIZES): string {
  if (!SCREEN_NAME.test(screen)) {
    throw new Error(`El nombre de la pantalla «${screen}» debe ir en minúsculas, números y guiones, como «libro-vacio».`);
  }
  return `${screen}-${size}-${SIZES[size].width}.png`;
}

export function evidenceDirectory(env: Record<string, string | undefined> = process.env): string {
  if (!env.VERIFY_OUT) throw new Error('Falta VERIFY_OUT: corre el guion con «pnpm verify compare» o define la carpeta de las capturas.');
  return env.VERIFY_OUT;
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
      const file = join(directory, captureFileName(name, size as keyof typeof SIZES));
      await page.screenshot({ path: file, fullPage: true, scale: 'css', style: HIDE_DEV_OVERLAY });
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
    context.setDefaultNavigationTimeout(SLOW_ROUTE_TIMEOUT_MS);
    context.setDefaultTimeout(SLOW_ROUTE_TIMEOUT_MS);
    const page = await context.newPage();
    await signInAs(page, role, options);
    return { browser, context, page, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
