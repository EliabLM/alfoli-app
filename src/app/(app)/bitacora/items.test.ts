import { describe, expect, it } from 'vitest';
import { describeAction } from '@/domain/audit';
import type { AuditRow } from '@/server/treasury';
import { toAuditItem } from './items';

const row = (entity: string, action: string): AuditRow => ({
  id: 'l-1',
  seq: '1',
  at: new Date('2026-12-07T15:00:00Z'),
  who: { name: 'Ana Prueba', role: 'TREASURER' },
  action,
  entity,
  label: describeAction({ action }),
  what: 'Baterista: Luis Pérez',
  changes: [],
  reversal: null,
  deviceAt: null,
});

describe('toAuditItem', () => {
  it('says when what was recorded without connection was recorded and when it was sent (issue 437)', () => {
    const offline = { ...row('Entry', 'entry.created'), at: new Date('2026-12-20T17:15:00Z'), deviceAt: new Date('2026-12-20T14:40:00Z') };

    expect(toAuditItem(offline, '2026-12-20').offline).toBe('Registrado sin conexión a las 9:40 a. m., enviado a las 12:15 p. m.');
    expect(toAuditItem(row('Entry', 'entry.created'), '2026-12-07').offline).toBeNull();
  });

  it('calls an outflow of a fund a Salida, which is not in the book (issue 170)', () => {
    expect(toAuditItem(row('Outflow', 'outflow.created'), '2026-12-07')).toMatchObject({ subject: 'Salida', inLedger: false });
  });

  it('calls an entry of the book a Movimiento, which can be seen there', () => {
    expect(toAuditItem(row('Entry', 'entry.created'), '2026-12-07')).toMatchObject({ subject: 'Movimiento', inLedger: true });
  });
});
