import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      {
        // Pure code (domain, helpers): no database.
        resolve: { alias },
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', '.claude/skills/**/*.test.ts'],
          exclude: ['src/**/*.int.test.ts'],
          env: { TZ: 'UTC' },
        },
      },
      {
        // React components in a simulated browser: no database, no server.
        // tsconfig keeps JSX for Next ("preserve"), so the tests compile it here.
        resolve: { alias },
        oxc: { jsx: { runtime: 'automatic' } },
        test: {
          name: 'component',
          include: ['src/**/*.test.tsx'],
          environment: 'jsdom',
        },
      },
      {
        // Against a real PostgreSQL 17 (DATABASE_URL and DATABASE_URL_APP).
        // Files run one at a time because they share the database.
        resolve: { alias },
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          fileParallelism: false,
          hookTimeout: 30_000,
          testTimeout: 30_000,
          // Synthetic values for Better Auth; never used outside tests.
          env: {
            BETTER_AUTH_SECRET: 'integration-tests-only-secret-not-for-any-deployment',
            BETTER_AUTH_URL: 'http://127.0.0.1:3000',
          },
        },
      },
    ],
  },
});
