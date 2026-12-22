import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UnsentPage from './page';

const { requireAppAccess, requireFlagOn, notFound, listFunds, listMoneyAccounts, listMembers, listMinistries, listLineItems } = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireFlagOn: vi.fn(async () => undefined),
  notFound: vi.fn(),
  listFunds: vi.fn(),
  listMoneyAccounts: vi.fn(),
  listMembers: vi.fn(),
  listMinistries: vi.fn(),
  listLineItems: vi.fn(),
}));

vi.mock('next/navigation', () => ({ notFound, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({}) }));
vi.mock('@/server/page-flags', () => ({ requireFlagOn }));
vi.mock('@/server/treasury', () => ({ listFunds, listMoneyAccounts, listMembers, listMinistries, listLineItems }));

async function show(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: { id: 'u1' }, church: { id: 'c1', name: 'Iglesia de Prueba', role } });
  listFunds.mockResolvedValue([{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }]);
  listMoneyAccounts.mockResolvedValue([{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true, balance: 0n }]);
  listMembers.mockResolvedValue([]);
  listMinistries.mockResolvedValue([]);
  listLineItems.mockResolvedValue([]);
  const page = await UnsentPage();
  if (page) render(page);
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the Sin enviar page (issue 442)', () => {
  it('is behind the offline-mode flag', async () => {
    await show('TREASURER');

    expect(requireFlagOn).toHaveBeenCalledWith('offline-mode');
  });

  it('gives the treasurer the screen, with the catalogs to correct what was refused', async () => {
    await show('TREASURER');

    expect(screen.getByRole('heading', { name: 'Sin enviar' })).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it('is not for the pastor, who writes nothing', async () => {
    await show('PASTOR');

    expect(notFound).toHaveBeenCalled();
  });
});
