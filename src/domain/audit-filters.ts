import { dateRangeQuery, readDateRange, type DateRange } from './date-filters';
import { offered, onlySet, queryOf, type QueryParams } from './query-filters';

export type AuditTopic = 'entries' | 'reconciliations' | 'funds' | 'members' | 'catalogs' | 'users';

export type AuditFilters = DateRange & { userId?: string; topics?: AuditTopic[] };

export const AUDIT_TOPICS: { id: AuditTopic; name: string; word: string; entities: readonly string[] }[] = [
  { id: 'entries', name: 'Movimientos', word: 'movimientos', entities: ['Entry'] },
  { id: 'reconciliations', name: 'Conciliaciones y reparto', word: 'conciliaciones', entities: ['Reconciliation'] },
  { id: 'funds', name: 'Fondos y salidas', word: 'fondos', entities: ['Fund', 'Outflow'] },
  { id: 'members', name: 'Miembros', word: 'miembros', entities: ['Member'] },
  { id: 'catalogs', name: 'Catálogos', word: 'catalogos', entities: ['Ministry', 'LineItem', 'MoneyAccount'] },
  { id: 'users', name: 'Usuarios y equipo', word: 'usuarios', entities: ['User', 'Invitation', 'Membership', 'PrivacyAcceptance', 'Church'] },
];

export function entitiesOf(topics: readonly AuditTopic[]): string[] {
  return AUDIT_TOPICS.filter((topic) => topics.includes(topic.id)).flatMap((topic) => topic.entities);
}

export function readAuditFilters(params: QueryParams): AuditFilters {
  const words = params.get('sobre')?.split(',') ?? [];
  const topics = AUDIT_TOPICS.filter((topic) => words.includes(topic.word)).map((topic) => topic.id);
  return onlySet({
    ...readDateRange(params),
    userId: params.get('quien') ?? undefined,
    topics: topics.length ? topics : undefined,
  });
}

export function auditFiltersToQuery({ from, to, userId, topics = [] }: AuditFilters): string {
  return queryOf({
    ...dateRangeQuery({ from, to }),
    quien: userId,
    sobre: AUDIT_TOPICS.filter((topic) => topics.includes(topic.id))
      .map((topic) => topic.word)
      .join(','),
  });
}

export function offeredAuditFilters({ userId, ...filters }: AuditFilters, people: readonly { id: string }[]): AuditFilters {
  return onlySet({ ...filters, userId: offered(people, userId) });
}
