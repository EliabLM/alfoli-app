import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditView } from './audit-view';
import { toAuditItem } from './items';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn() }) }));

afterEach(cleanup);

/** Invented data: never a real member or treasurer of the pilot church. */
const nameChange = toAuditItem(
  {
    id: '1',
    seq: '1',
    at: new Date('2026-12-14T14:12:00Z'),
    who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
    action: 'user.nameChanged',
    entity: 'User',
    label: { sentence: 'cambió su nombre', badge: 'Cambió su nombre', title: 'Nombre cambiado', tone: 'edit', icon: 'edit' },
    what: 'Lucía Vargas Ríos',
    changes: [{ field: 'Nombre', before: 'Lucía Vargas', after: 'Lucía Vargas Ríos' }],
    reversal: null,
  },
  '2026-12-14',
);

describe('Bitácora: a change of name (ALF-95)', () => {
  it('the phone list says the name before and after, as the Design', () => {
    render(<AuditView churchName="Iglesia de Prueba" today="2026-12-14" first={{ items: [nameChange], nextCursor: null }} loadMore={vi.fn()} />);

    const row = within(screen.getByRole('region', { name: nameChange.dayText })).getByRole('link');
    expect(row.textContent).toContain('Lucía Vargas Ríos cambió su nombre');
    expect(row.textContent).toContain('Antes: Lucía Vargas · Después: Lucía Vargas Ríos');
  });
});

const passwordChange = toAuditItem(
  {
    id: '2',
    seq: '2',
    at: new Date('2026-12-14T14:15:00Z'),
    who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
    action: 'user.passwordChanged',
    entity: 'User',
    label: { sentence: 'cambió su clave', badge: 'Cambió su clave', title: 'Clave cambiada', tone: 'edit', icon: 'edit' },
    what: 'Lucía Vargas Ríos',
    changes: [],
    reversal: null,
  },
  '2026-12-14',
);

describe('Bitácora: a change of password (ALF-111)', () => {
  it('the phone list says there is nothing of the password, instead of the name again', () => {
    render(<AuditView churchName="Iglesia de Prueba" today="2026-12-14" first={{ items: [passwordChange], nextCursor: null }} loadMore={vi.fn()} />);

    const row = within(screen.getByRole('region', { name: passwordChange.dayText })).getByRole('link');
    expect(row.textContent).toContain('Lucía Vargas Ríos cambió su clave');
    expect(row.textContent).toContain('Sin datos de la clave');
    expect(row.textContent?.split('Lucía Vargas Ríos')).toHaveLength(2);
  });
});
