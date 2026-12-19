import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', '.claude/skills/**/*.test.ts'],
          exclude: ['src/**/*.int.test.ts', 'scripts/**/*.int.test.ts'],
          env: { TZ: 'UTC' },
        },
      },
      {
        resolve: { alias },
        oxc: { jsx: { runtime: 'automatic' } },
        test: {
          name: 'component',
          include: ['src/**/*.test.tsx'],
          environment: 'jsdom',
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts', 'scripts/**/*.int.test.ts'],
          fileParallelism: false,
          hookTimeout: 30_000,
          testTimeout: 30_000,
          env: {
            BETTER_AUTH_SECRET: 'integration-tests-only-secret-not-for-any-deployment',
            BETTER_AUTH_URL: 'http://127.0.0.1:3000',
          },
        },
      },
    ],
  },
});
