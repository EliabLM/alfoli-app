import type { Browser, BrowserContext, Page } from '@playwright/test';
import { TEST_CHURCH } from '../../e2e/fixtures';

export type Role = 'treasurer' | 'pastor';

export type BrowserOptions = { baseURL?: string; church?: typeof TEST_CHURCH };

export const SIZES = { laptop: { width: 1366, height: 900 }, celular: { width: 390, height: 844 } } as const;

export function verifyUrl(_port?: number): string {
  return '';
}

export async function signInAs(_page: Page, _role: Role, _options: BrowserOptions = {}): Promise<void> {}

export async function captureBoth(_page: Page, _directory: string, _name: string): Promise<string[]> {
  return [];
}

export type Session = { browser: Browser; context: BrowserContext; page: Page; close: () => Promise<void> };

export async function openSession(_role: Role, _options: BrowserOptions & { headless?: boolean } = {}): Promise<Session> {
  throw new Error('not implemented');
}
