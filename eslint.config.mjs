import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';
import { noComments, RULE_ID } from './scripts/lint/no-comments.ts';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'src/generated/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    // The domain module is pure: no framework, no database.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['next', 'next/*', 'react', '@prisma/*', '@/generated/*', '@/server/*', 'pg', 'better-auth', 'better-auth/*'] },
      ],
    },
  },
  {
    // The browser cuts a pasted text to `maxLength` without a word (#142): the
    // limit is the service's, which refuses the whole text with its message. A
    // field that really needs it says why: `eslint-disable-next-line no-restricted-syntax -- …`.
    files: ['src/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...['JSXAttribute[name.name=/^maxlength$/i]', 'Property[key.name=/^maxlength$/i]'].map((selector) => ({
          selector,
          message: 'No use maxLength: el navegador corta en silencio lo pegado. Rechace el texto largo con su mensaje.',
        })),
      ],
    },
  },
  {
    files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    plugins: { alfoli: { rules: { 'no-comments': noComments } } },
    rules: { [RULE_ID]: 'error' },
  },
];

export default config;
