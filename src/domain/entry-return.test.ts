import { describe, expect, it } from 'vitest';
import { entryReturnPath, fundEntryQuery } from './entry-return';

const funds = [
  { id: 'f-gn', kind: 'GENERAL' },
  { id: 'f-pt', kind: 'REGULAR' },
  { id: 'f-rt', kind: 'RETIRED' },
] as const;

const back = (query: string, entryFundId?: string) => entryReturnPath(new URLSearchParams(query), funds, entryFundId);

describe('where editing or reversing an entry goes back to (issue 319)', () => {
  it('is the ledger with its filters, read by the reader of the ledger', () => {
    expect(back('desde=2026-12-01&tipo=ofrenda&cuenta=a-ef&estado=pendiente', 'f-gn')).toBe(
      '/libro?desde=2026-12-01&tipo=ofrenda&cuenta=a-ef&estado=pendiente',
    );
  });

  it('is the ledger of the fund the link came from, with its filters', () => {
    expect(back(fundEntryQuery('f-pt', { from: '2026-12-01', to: '2026-12-31', sides: ['OUT'] }), 'f-gn')).toBe(
      '/fondos/f-pt?desde=2026-12-01&hasta=2026-12-31&sentido=sale',
    );
    expect(back(fundEntryQuery('f-pt', {}), 'f-gn')).toBe('/fondos/f-pt');
  });

  it('is the ledger of the fund of an entry opened directly, unless it is the General one', () => {
    expect(back('', 'f-pt')).toBe('/fondos/f-pt');
    expect(back('', 'f-rt')).toBe('/fondos/f-rt');
    expect(back('', 'f-gn')).toBe('/libro');
    expect(back('')).toBe('/libro');
  });

  it('is the reconciliation when the link came from it', () => {
    expect(back('volver=conciliacion', 'f-gn')).toBe('/conciliacion');
    expect(back('volver=conciliacion', 'f-pt')).toBe('/conciliacion');
  });

  it('ignores what it does not recognise and never leaves the app', () => {
    expect(back('volver=https://otro.test&fondo=//otro.test&desde=ayer&next=/x', 'f-gn')).toBe('/libro');
    expect(back('fondo=f-gn&sentido=sale', 'f-gn')).toBe('/libro');
    expect(back('fondo=f-borrado&desde=ayer', 'f-pt')).toBe('/fondos/f-pt');
  });
});
