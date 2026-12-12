import { describe, expect, it, vi } from 'vitest';
import { EarlierSubmissionError, TreasuryError } from '@/server/treasury/context';
import { runTreasuryAction } from './run-treasury-action';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/current', () => ({ requireAppAccess: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/server/treasury', () => import('@/server/treasury/context'));

const refusedWith = (error: Error) =>
  runTreasuryAction('/libro', async () => {
    throw error;
  });

describe('un envío repetido (issue 301)', () => {
  it('avisa que el anterior sí quedó, para que la pantalla vuelva a pedir los datos', async () => {
    expect(await refusedWith(new EarlierSubmissionError('Ya quedó.', 'e1'))).toEqual({ error: 'Ya quedó.', done: 0, earlier: true });
  });

  it('cualquier otro rechazo no lo dice', async () => {
    expect(await refusedWith(new TreasuryError(['Revise el monto.']))).toEqual({ error: 'Revise el monto.', done: 0 });
  });
});
