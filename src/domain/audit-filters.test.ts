import { describe, expect, it } from 'vitest';
import { AUDIT_TOPICS, auditFiltersToQuery, entitiesOf, offeredAuditFilters, readAuditFilters, type AuditFilters } from './audit-filters';

const read = (query: string) => readAuditFilters(new URLSearchParams(query));
const people = [{ id: 'u-1', name: 'Lucía Inventada' }];

describe('the groups of «Sobre qué»', () => {
  it('offers the six of the spec, in its order', () => {
    expect(AUDIT_TOPICS.map((topic) => topic.name)).toEqual([
      'Movimientos',
      'Conciliaciones y reparto',
      'Fondos y salidas',
      'Miembros',
      'Catálogos',
      'Usuarios y equipo',
    ]);
  });

  it.each([
    ['entries', ['Entry']],
    ['reconciliations', ['Reconciliation']],
    ['funds', ['Fund', 'Outflow']],
    ['members', ['Member']],
    ['catalogs', ['Ministry', 'LineItem', 'MoneyAccount']],
    ['users', ['User', 'Invitation', 'Membership', 'PrivacyAcceptance', 'Church']],
  ] as const)('puts under %s what was done to %o', (topic, entities) => {
    expect(entitiesOf([topic])).toEqual(entities);
  });

  it('joins the entities of several groups', () => {
    expect(entitiesOf(['entries', 'members'])).toEqual(['Entry', 'Member']);
    expect(entitiesOf([])).toEqual([]);
  });
});

describe('the filters of the log in the address', () => {
  it('reads dates, who and several groups', () => {
    expect(read('desde=2026-11-01&hasta=2026-11-30&quien=u-1&sobre=fondos,miembros')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      userId: 'u-1',
      topics: ['funds', 'members'],
    });
  });

  it('ignores what it does not know', () => {
    expect(read('sobre=nada&quien=&desde=ayer&otra=1')).toEqual({});
    expect(read('sobre=nada,catalogos,catalogos')).toEqual({ topics: ['catalogs'] });
  });

  it('writes them back in a fixed order, and reads its own address', () => {
    const filters: AuditFilters = { from: '2026-11-01', userId: 'u-1', topics: ['users', 'entries'] };

    expect(auditFiltersToQuery(filters)).toBe('desde=2026-11-01&quien=u-1&sobre=movimientos%2Cusuarios');
    expect(read(auditFiltersToQuery(filters))).toEqual({ ...filters, topics: ['entries', 'users'] });
    expect(auditFiltersToQuery({})).toBe('');
    expect(auditFiltersToQuery({ topics: [] })).toBe('');
  });

  it('keeps only the people of the church', () => {
    expect(offeredAuditFilters({ userId: 'u-1', topics: ['funds'] }, people)).toEqual({ userId: 'u-1', topics: ['funds'] });
    expect(offeredAuditFilters({ userId: 'u-9', to: '2026-01-01' }, people)).toEqual({ to: '2026-01-01' });
  });
});
