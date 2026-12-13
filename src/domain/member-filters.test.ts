import { describe, expect, it } from 'vitest';
import { memberFiltersToQuery, readMemberFilters } from './member-filters';

const read = (query: string) => readMemberFilters(new URLSearchParams(query));

describe('the filters of Miembros in the address', () => {
  it('reads the search as typed and the state', () => {
    expect(read('buscar=ana+&estado=desactivados')).toEqual({ search: 'ana ', status: 'INACTIVE' });
    expect(read('estado=activos')).toEqual({ status: 'ACTIVE' });
  });

  it('shows everyone by default and ignores what it does not know', () => {
    expect(read('')).toEqual({});
    expect(read('buscar=&estado=otros&miembro=x')).toEqual({});
  });

  it('writes them back, and nothing when there is nothing to filter', () => {
    expect(memberFiltersToQuery({ search: 'Muñoz', status: 'ACTIVE' })).toBe('buscar=Mu%C3%B1oz&estado=activos');
    expect(memberFiltersToQuery({ status: 'INACTIVE' })).toBe('estado=desactivados');
    expect(memberFiltersToQuery({ search: '' })).toBe('');
  });
});
