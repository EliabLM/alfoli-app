import { describe, expect, it } from 'vitest';
import { formatTable } from './query';

describe('formatTable', () => {
  it('aligns the columns under their header and counts the rows', () => {
    const text = formatTable({
      columns: ['concept', 'amount'],
      rows: [
        ['Ofrenda', '120000.00'],
        ['Gasto de luz', '45000.00'],
      ],
    });

    expect(text.split('\n')).toEqual([
      'concept      | amount',
      '-------------+----------',
      'Ofrenda      | 120000.00',
      'Gasto de luz | 45000.00',
      '(2 filas)',
    ]);
  });

  it('writes NULL, ISO dates and JSON the same way every time', () => {
    const text = formatTable({
      columns: ['a', 'b', 'c'],
      rows: [[null, new Date('2026-12-19T15:00:00.000Z'), { id: 1 }]],
    });

    expect(text).toContain('NULL | 2026-12-19T15:00:00.000Z | {"id":1}');
    expect(text.endsWith('(1 fila)')).toBe(true);
  });

  it('says so when nothing came back', () => {
    expect(formatTable({ columns: ['id'], rows: [] })).toBe('id\n--\n(0 filas)');
  });

  it('keeps a multi-line value on one line', () => {
    expect(formatTable({ columns: ['note'], rows: [['uno\ndos']] })).toContain('uno dos');
  });
});
