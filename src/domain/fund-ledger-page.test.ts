import { describe, expect, it } from 'vitest';
import { fundLedger, type Outflow } from './fund-ledger';
import { fundLedgerPage, type FundLedgerPageRequest } from './fund-ledger-page';

const FUND = 'f-dd';

const outflow = (index: number): Outflow => ({
  id: `salida-${String(index).padStart(2, '0')}`,
  fundId: FUND,
  date: index <= 35 ? '2026-11-20' : '2026-12-03',
  concept: `Salida ${index}`,
  amount: 100_000n,
  recordedAt: new Date(Date.UTC(2026, 11, 1, 12, 0, index)),
});

const outflows = Array.from({ length: 70 }, (_, index) => outflow(index + 1));
const openings = [{ ...outflow(0), date: '2026-10-31', amount: 10_000_000n }];
const book = fundLedger({ id: FUND }, [], outflows, [], openings);
const sources = [...outflows, ...openings];

const page = (request: FundLedgerPageRequest = {}) => fundLedgerPage(book, sources, request);
const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);
const newestFirst = ids(book.rows);

describe('el libro del fondo por páginas (issue 262)', () => {
  it('muestra 30, lo más reciente arriba, y sigue sin repetir ni saltar', () => {
    const first = page();
    const second = page({ after: first.page.nextCursor! });
    const third = page({ after: second.page.nextCursor! });

    expect(first.page.rows).toHaveLength(30);
    expect(first.page.total).toBe(71);
    expect([...ids(first.page.rows), ...ids(second.page.rows), ...ids(third.page.rows)]).toEqual(newestFirst);
    expect(third.page.nextCursor).toBeNull();
  });

  it('empieza donde terminó aunque la fila del cursor ya no esté', () => {
    const first = page();
    const last = first.page.rows.at(-1)!.id;
    const left = outflows.filter((item) => item.id !== last);

    const next = fundLedgerPage(fundLedger({ id: FUND }, [], left, [], openings), [...left, ...openings], {
      after: first.page.nextCursor!,
    });

    expect(next.page.rows[0].id).toBe(newestFirst[30]);
  });

  it('el saldo de cada fila, el del fondo y el aviso son los del libro entero, con y sin filtros', () => {
    const balances = new Map(book.rows.map((row) => [row.id, row.balance]));
    const filtered = page({ filters: { to: '2026-11-30', sides: ['OUT'] } });

    expect(filtered.page.total).toBe(35);
    expect(filtered.page.rows.map((row) => row.balance)).toEqual(filtered.page.rows.map((row) => balances.get(row.id)));
    expect(filtered).toMatchObject({ balance: 3_000_000n, negative: false, movementCount: 71 });
  });

  it('filtra toda la historia, no solo la primera página', () => {
    expect(ids(page({ filters: { sides: ['IN'] } }).page.rows)).toEqual(['salida-00']);
  });

  it('devuelve los filtros que aplicó', () => {
    expect(page({ filters: { from: '2026-12-01' } }).filters).toEqual({ from: '2026-12-01' });
    expect(page().filters).toEqual({});
  });

  it('trae las filas que se veían y, si lo guardado queda más abajo, solo esa fila aparte (#431)', () => {
    expect(page({ size: 60 }).page.rows).toHaveLength(60);

    const reload = page({ showing: 'salida-10' });

    expect(reload.page.rows).toHaveLength(30);
    expect(reload.saved).toEqual({ row: book.rows.find((row) => row.id === 'salida-10'), position: 60 });
  });

  it('no la manda aparte si ya va en la página, ni si los filtros la dejan fuera', () => {
    expect(page({ showing: 'salida-70' }).saved).toBeUndefined();
    expect(page({ showing: 'salida-10', filters: { sides: ['IN'] } }).saved).toBeUndefined();
    expect(page({ showing: 'salida-10', filters: { sides: ['IN'] } }).page.rows).toHaveLength(1);
    expect(page({ showing: 'de-otro-fondo' }).saved).toBeUndefined();
  });
});
