import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';

/**
 * E2E against the production build (`pnpm build` first). The global setup
 * empties the database and registers a test church, so DATABASE_URL and
 * DATABASE_URL_APP must point to a test database.
 */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'retain-on-failure', locale: 'es-CO', timezoneId: 'America/Bogota' },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'pnpm start --hostname 127.0.0.1 --port 3000',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Every sign in of the run comes from one IP, and Better Auth only forgets
    // them after 60 s without any (src/server/auth.ts): high enough for the
    // whole suite and for --repeat-each.
    env: { AUTH_SIGN_IN_MAX_ATTEMPTS: '1000' },
  },
});
