import { describe, expect, it } from 'vitest';
import { offered, onlySet, queryFromPage, queryOf, wordFrom } from './query-filters';

describe('the filters of a table in the address', () => {
  it('writes only the ones that are set, in the order given', () => {
    expect(queryOf({ desde: '2026-11-01', cuenta: undefined, estado: '', tipo: 'diezmo,ofrenda' })).toBe('desde=2026-11-01&tipo=diezmo%2Cofrenda');
    expect(queryOf({})).toBe('');
  });

  it('takes what Next gives a page, and the first value of a repeated one', () => {
    expect(queryFromPage({ estado: 'pendiente', cuenta: ['a-1', 'a-2'], rubro: undefined })).toBe('estado=pendiente&cuenta=a-1');
  });

  it('reads a word it knows and ignores the rest', () => {
    const words = { PENDING: 'pendiente', RECONCILED: 'conciliado' };
    const read = (query: string) => wordFrom(new URLSearchParams(query), 'estado', words);

    expect(read('estado=conciliado')).toBe('RECONCILED');
    expect(read('estado=anulado')).toBeUndefined();
    expect(read('estado=PENDING')).toBeUndefined();
    expect(read('')).toBeUndefined();
  });

  it('keeps an id only if the table offers it', () => {
    expect(offered([{ id: 'a-1' }, { id: 'a-2' }], 'a-2')).toBe('a-2');
    expect(offered([{ id: 'a-1' }], 'a-otra')).toBeUndefined();
    expect(offered([{ id: 'a-1' }], null)).toBeUndefined();
  });

  it('leaves out the filters that are not set', () => {
    expect(Object.keys(onlySet({ accountId: 'a-1', memberId: undefined, status: '' }))).toEqual(['accountId']);
  });
});
