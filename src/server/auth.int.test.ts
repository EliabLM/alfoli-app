import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auth } from './auth';
import { createChurch } from './churches';
import { getDb } from './db';

const treasurer = { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123' };

beforeEach(async () => {
  await resetDatabase();
  await createChurch(getDb(), { churchName: 'Iglesia Monte de Prueba', treasurer });
});

afterAll(async () => {
  await Promise.all([getDb().$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('sign in', () => {
  it('lets the treasurer created by the onboarding script in with email and password', async () => {
    const result = await auth.api.signInEmail({ body: { email: treasurer.email, password: treasurer.password } });

    expect(result.user.email).toBe('ana@ejemplo.test');
    expect(result.token).toEqual(expect.any(String));
  });

  it('rejects a wrong password', async () => {
    const attempt = auth.api.signInEmail({ body: { email: treasurer.email, password: 'otra-clave-123' } });

    await expect(attempt).rejects.toMatchObject({ statusCode: 401 });
  });

  it('does not allow open sign up', async () => {
    const attempt = auth.api.signUpEmail({
      body: { name: 'Intruso', email: 'intruso@ejemplo.test', password: 'clave-segura-123' },
    });

    await expect(attempt).rejects.toMatchObject({ statusCode: 400 });
  });
});
