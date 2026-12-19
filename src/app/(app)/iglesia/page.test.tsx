import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChurchDetailsPage from './page';

const { requireAppAccess, enabled, getChurchDetails } = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  enabled: { flags: new Set<string>() },
  getChurchDetails: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({}) }));
vi.mock('@/server/page-flags', () => ({ requireFlagOn: async () => {}, getEnabledFlags: async () => enabled.flags }));
vi.mock('@/server/treasury', () => ({ getChurchDetails }));
vi.mock('./actions', () => ({ saveChurchDetailsAction: vi.fn() }));

const DETAILS = {
  name: 'Casa de Oración Ejemplo',
  nit: '',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

async function show(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: { id: 'u1' }, church: { id: 'c1', name: 'Casa de Oración Ejemplo', role } });
  getChurchDetails.mockResolvedValue({ details: DETAILS, activeSince: new Date('2026-12-01T15:00:00Z') });
  render(await ChurchDetailsPage());
}

beforeEach(() => {
  vi.clearAllMocks();
  enabled.flags = new Set();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T15:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Datos de la iglesia y la copia en Excel', () => {
  it('no muestra la tarjeta mientras el flag excel-export está apagado', async () => {
    await show('TREASURER');

    expect(screen.queryByRole('region', { name: 'Copia de todo en Excel' })).toBeNull();
  });

  it.each(['TREASURER', 'PASTOR'] as const)('con el flag encendido ofrece la tarjeta al %s, con el nombre del archivo', async (role) => {
    enabled.flags = new Set(['excel-export']);
    await show(role);

    const card = within(screen.getByRole('region', { name: 'Copia de todo en Excel' }));
    expect(card.getByText(/Se llama Casa-de-Oración-Ejemplo-2026-12-18\.xlsx\./)).toBeTruthy();
    expect(card.getByRole('button', { name: 'Descargar Excel' })).toBeTruthy();
  });
});
