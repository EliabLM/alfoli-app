import { defineConfig, devices } from '@playwright/test';
import { MAIL_LOG } from './e2e/mail-log';

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';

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
    env: {
      AUTH_SIGN_IN_MAX_ATTEMPTS: '1000',
      SIGNUP_MAX_ATTEMPTS: '1000',
      PASSWORD_RESET_MAX_ATTEMPTS_PER_EMAIL: '2',
      PASSWORD_RESET_MAX_ATTEMPTS_PER_IP: '4',
      ALFOLI_LEGAL_ADDRESS: 'Carrera 9 # 8-7',
      ALFOLI_LEGAL_CITY: 'Villa Ejemplo',
      ALFOLI_LEGAL_PHONE: '601 000 0000',
      ALFOLI_LEGAL_EMAIL: 'alfoli@ejemplo.test',
      ALFOLI_MAIL_LOG: MAIL_LOG,
    },
  },
});
