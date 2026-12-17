import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MinutesBlock, MinutesSummary as Summary } from '@/domain/minutes';
import type { MinutesLine } from '@/server/treasury';
import { MinutesBlocks, MinutesSummary } from './minutes-sheet';

afterEach(cleanup);

const pesos = (amount: number) => BigInt(amount) * 100n;

const summary: Summary = {
  tithes: pesos(15_024_000),
  offerings: pesos(781_000),
  fortnight: pesos(15_805_000),
  previous: 0n,
  total: pesos(15_805_000),
  distributed: pesos(14_202_000),
  left: pesos(1_603_000),
};

let sequence = 0;
const line = (extra: Partial<MinutesLine>): MinutesLine => ({
  id: `l-${++sequence}`,
  type: 'INCOME',
  date: '2026-11-28',
  concept: 'Movimiento',
  fundId: 'f',
  fundName: 'Ofrendas',
  toFundId: null,
  accountId: 'a-ef',
  accountName: 'Efectivo',
  ministryId: null,
  ministryName: null,
  lineItemId: null,
  lineItemName: null,
  relatedParty: false,
  amount: pesos(1_000),
  transfer: null,
  income: pesos(1_000),
  expense: null,
  net: pesos(1_000),
  memberId: null,
  memberName: null,
  anonymous: false,
  balance: 0n,
  reconciled: true,
  reversal: null,
  reversed: false,
  reversible: true,
  reversedType: null,
  earlier: false,
  reverses: null,
  laterReversal: null,
  ...extra,
});
const money = (amount: number) => ({ amount: pesos(Math.abs(amount)), net: pesos(amount) });
const block = (kind: MinutesBlock['kind'], rows: MinutesLine[], subtotal: number, byAccount: MinutesBlock['byAccount'] = []) => ({
  kind,
  rows,
  subtotal: pesos(subtotal),
  byAccount,
});

describe('MinutesSummary', () => {
  it('reads the seven lines of the sheet, what was distributed as money going out', () => {
    render(<MinutesSummary summary={summary} />);
    const region = screen.getByRole('region', { name: 'Resumen de la quincena' });
    const lines = within(region)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

    expect(lines).toEqual([
      ['Diezmos', '$15.024.000'],
      ['Ofrendas', '$781.000'],
      ['Total quincena', '$15.805.000'],
      ['Saldo anterior', '$0'],
      ['Total', '$15.805.000'],
      ['Repartido', '−$14.202.000'],
      ['Queda', '$1.603.000'],
    ]);
  });
});

describe('MinutesBlocks', () => {
  const tithes = block(
    'TITHES',
    [
      line({ memberName: 'Álvarez Inventado', ...money(3_024_000), accountName: 'Nequi del pastor' }),
      line({ memberName: 'Familia Ríos Prueba', ...money(5_000_000), earlier: true, date: '2026-11-02' }),
      line({ anonymous: true, ...money(1_000_000) }),
    ],
    9_024_000,
    [
      { accountId: 'a-ef', name: 'Efectivo', amount: pesos(6_000_000) },
      { accountId: 'a-np', name: 'Nequi del pastor', amount: pesos(3_024_000) },
    ],
  );
  const distribution = block(
    'DISTRIBUTION',
    [
      line({
        type: 'FUND_TRANSFER',
        concept: 'Traslado al Diezmo de diezmos',
        ...money(1_502_000),
        net: 0n,
        transfer: { toFundName: 'Diezmo de diezmos', toAccountId: null, toAccountName: null },
      }),
      line({ type: 'EXPENSE', concept: 'Pastor principal', lineItemName: 'Nómina', ...money(-12_700_000) }),
    ],
    14_202_000,
  );
  const others = block(
    'OTHER_EXPENSES',
    [line({ type: 'EXPENSE', concept: 'Compra de bombillos', ministryName: 'Administración', lineItemName: 'Mantenimiento', date: '2026-11-25', ...money(-45_000) })],
    -45_000,
  );
  const transfers = block(
    'TRANSFERS',
    [
      line({
        type: 'ACCOUNT_TRANSFER',
        concept: 'Consignación del efectivo',
        date: '2026-11-27',
        ...money(300_000),
        net: 0n,
        transfer: { toFundName: null, toAccountId: 'a-nt', toAccountName: 'Nequi del tesorero' },
      }),
    ],
    300_000,
  );
  const reversals = block(
    'REVERSALS',
    [
      line({
        type: 'REVERSAL',
        reversedType: 'EXPENSE',
        concept: 'Anulación: Compra de escobas',
        reversal: { reason: 'se registró dos veces' },
        reverses: { title: 'Quincena del 15-nov-2026' },
        ...money(40_000),
      }),
    ],
    40_000,
  );
  const sheet = { summary, blocks: [tithes, block('OFFERINGS', [line({ concept: 'Ofrenda del culto', ...money(781_000) })], 781_000), distribution, others, transfers, reversals] };

  const region = (name: string) => screen.getByRole('region', { name });

  it('shows each block with how many it has and its subtotal', () => {
    render(<MinutesBlocks sheet={sheet} />);

    expect(screen.getAllByRole('region').map((one) => one.getAttribute('aria-label') ?? one.querySelector('h2')?.textContent)).toEqual([
      'Diezmos',
      'Ofrendas',
      'Reparto',
      'Otros gastos',
      'Traslados',
      'Anulaciones',
    ]);
    expect(within(region('Diezmos')).getByTestId('block-head').textContent).toBe('Diezmos3 diezmos$9.024.000');
    expect(within(region('Ofrendas')).getByTestId('block-head').textContent).toBe('Ofrendas1 ofrenda$781.000');
    expect(within(region('Otros gastos')).getByTestId('block-head').textContent).toBe('Otros gastos1 gasto−$45.000');
  });

  it('shows the name of the member under an offering that has one, and keeps the others as they were (issue 360)', () => {
    const offerings = block(
      'OFFERINGS',
      [
        line({ concept: 'Ofrenda', memberName: 'Familia Ríos Prueba', ...money(150_000) }),
        line({ concept: 'Ofrenda del culto', ...money(631_000) }),
      ],
      781_000,
    );
    render(<MinutesBlocks sheet={{ ...sheet, blocks: [offerings] }} />);

    expect(within(region('Ofrendas')).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'OfrendaFamilia Ríos Prueba$150.000Efectivo',
      'Ofrenda del culto$631.000Efectivo',
    ]);
  });

  it('lists the tithes by member with their account, the anonymous ones as «Anónimo», and the subtotal by account', () => {
    render(<MinutesBlocks sheet={sheet} />);
    const rows = within(region('Diezmos')).getAllByRole('listitem');

    expect(rows.map((row) => row.textContent)).toEqual([
      'Álvarez Inventado$3.024.000Nequi del pastor',
      'Familia Ríos PruebaFecha anterior · 2-nov-2026$5.000.000Efectivo',
      'Anónimo$1.000.000Efectivo',
    ]);
    const byAccount = within(region('Diezmos')).getByRole('group', { name: 'Subtotal por cuenta' });
    expect(byAccount.textContent).toBe('Subtotal por cuentaEfectivo$6.000.000Nequi del pastor$3.024.000');
  });

  it('reads the distribution with the tithe of tithes as a transfer to its fund, what was distributed and what is left', () => {
    render(<MinutesBlocks sheet={sheet} />);
    const reparto = region('Reparto');

    expect(within(reparto).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Diezmo de diezmosTraslado al fondo Diezmo de diezmos$1.502.000Efectivo',
      'Pastor principalNómina$12.700.000Efectivo',
    ]);
    expect(reparto.textContent).toContain('Total repartido $14.202.000 · Queda $1.603.000');
  });

  describe('a distribution its closing passed to the book (issue 165)', () => {
    const part = (id: string, position: number, index: number) => ({ distribution: true, distributionLine: { id, position, part: index } });
    const toFund = (name: string) => ({ toFundName: name, toAccountId: null, toAccountName: null });
    const passed = block(
      'DISTRIBUTION',
      [
        line({ type: 'FUND_TRANSFER', concept: 'Diezmo de diezmos', lineItemName: 'Diezmo de diezmos', ...money(144_000), net: 0n, transfer: toFund('Diezmo de diezmos'), ...part('l-dd', 0, 0) }),
        line({ type: 'EXPENSE', concept: 'Pastor Samuel Ortiz', lineItemName: 'Nómina', ...money(-1_800_000), ...part('l-pastor', 1, 0) }),
        line({ type: 'EXPENSE', concept: 'Pastor Samuel Ortiz', lineItemName: 'Nómina', ...money(-1_200_000), accountName: 'Nequi del tesorero', ...part('l-pastor', 1, 1) }),
        line({ type: 'FUND_TRANSFER', concept: 'Gabinete infantil', lineItemName: 'Gabinete infantil', ...money(150_000), net: 0n, transfer: toFund('Gabinete infantil'), ...part('l-kids', 2, 0) }),
      ],
      3_294_000,
    );
    const money_ = {
      available: pesos(7_287_500),
      distributed: pesos(3_294_000),
      left: pesos(3_993_500),
      overdrafts: [],
      accounts: [
        { accountId: 'a-ef', name: 'Efectivo', available: pesos(3_250_000), distributed: pesos(1_950_000), left: pesos(1_300_000) },
        { accountId: 'a-nt', name: 'Nequi del tesorero', available: pesos(2_637_500), distributed: pesos(1_344_000), left: pesos(1_293_500) },
        { accountId: 'a-np', name: 'Nequi del pastor', available: pesos(1_400_000), distributed: 0n, left: pesos(1_400_000) },
      ],
    };

    it('has a row for each part: the first one of a line with its concept, line item and type, the rest with their account', () => {
      render(<MinutesBlocks sheet={{ summary, blocks: [passed], distribution: money_ }} />);

      expect(within(region('Reparto')).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
        'Diezmo de diezmosDiezmo de diezmos · Traslado a Diezmo de diezmos$144.000Efectivo',
        'Pastor Samuel OrtizNómina · Pago$1.800.000Efectivo',
        'Nequi del tesorero$1.200.000',
        'Gabinete infantilGabinete infantil · Traslado a Gabinete infantil$150.000Efectivo',
      ]);
    });

    it('starts a line at its first row, even when the parts before it were in zero and created nothing', () => {
      const onlyNequi = block(
        'DISTRIBUTION',
        [line({ type: 'EXPENSE', concept: 'Pastor Samuel Ortiz', lineItemName: 'Nómina', ...money(-1_200_000), accountName: 'Nequi del tesorero', ...part('l-pastor', 0, 1) })],
        1_200_000,
      );
      render(<MinutesBlocks sheet={{ summary, blocks: [onlyNequi], distribution: money_ }} />);

      expect(within(region('Reparto')).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
        'Pastor Samuel OrtizNómina · Pago$1.200.000Nequi del tesorero',
      ]);
    });

    it('says what there was, what was distributed and what is left, in all and in each account', () => {
      render(<MinutesBlocks sheet={{ summary, blocks: [passed], distribution: money_ }} />);
      const totals = within(region('Reparto')).getByRole('group', { name: 'Lo que queda' });

      expect(within(totals).getAllByRole('term').map((term) => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
        ['Disponible', '$7.287.500'],
        ['Total repartido', '$3.294.000'],
        ['Queda', '$3.993.500'],
        ['Queda en Efectivo', '$1.300.000'],
        ['Queda en Nequi del tesorero', '$1.293.500'],
        ['Queda en Nequi del pastor', '$1.400.000'],
      ]);
      expect(region('Reparto').textContent).toContain('Las líneas en cero no salen.');
    });
  });

  it('tells the other expenses, the transfers and the reversals with their detail', () => {
    render(<MinutesBlocks sheet={sheet} />);

    expect(within(region('Otros gastos')).getByRole('listitem').textContent).toBe(
      'Compra de bombillosAdministración · Mantenimiento · 25-nov-2026−$45.000Efectivo',
    );
    expect(within(region('Traslados')).getByRole('listitem').textContent).toBe(
      'Consignación del efectivoEfectivo → Nequi del tesorero · 27-nov-2026$300.000',
    );
    expect(region('Traslados').textContent).toContain('Entre cuentas: no cambian el total.');
    expect(within(region('Anulaciones')).getByRole('listitem').textContent).toBe(
      'Anula «Compra de escobas» (se registró dos veces)Movimiento de «Quincena del 15-nov-2026»$40.000Efectivo',
    );
  });

  it('names who gave the tithe a reversal undoes (issue #212)', () => {
    const reversal = line({ type: 'REVERSAL', reversedType: 'INCOME', concept: 'Anulación: Diezmo', memberName: 'Familia Ríos Prueba', ...money(-40_000) });
    render(<MinutesBlocks sheet={{ summary, blocks: [block('REVERSALS', [reversal], -40_000)] }} />);

    expect(within(region('Anulaciones')).getByRole('listitem').textContent).toContain('Anula «Diezmo · Familia Ríos Prueba»');
  });

  it('reads the opening balances by account, with a real money that did not square on its line (ticket #177)', () => {
    const check = {
      accountId: 'a-nt',
      name: 'Nequi del tesorero',
      kind: 'REGULAR' as const,
      active: true,
      expected: pesos(2_340_000),
      real: pesos(2_320_000),
      difference: -pesos(20_000),
      note: 'Falta un recibo',
    };
    const opening = block('OPENING', [line({ type: 'OPENING_BALANCE', concept: 'Saldo inicial' })], 3_590_000, [
      { accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_250_000) },
      { accountId: 'a-nt', name: 'Nequi del tesorero', amount: pesos(2_340_000), check },
      { accountId: 'a-np', name: 'Nequi del pastor', amount: 0n },
    ]);
    render(<MinutesBlocks sheet={{ summary, blocks: [opening] }} />);
    const balances = region('Saldos iniciales');

    expect(within(balances).getByTestId('block-head').textContent).toBe('Saldos iniciales3 cuentas$3.590.000');
    expect(within(balances).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Efectivo$1.250.000',
      'Nequi del tesoreroPlata real $2.320.000 · Falta $20.000Nota: Falta un recibo$2.340.000',
      'Nequi del pastor$0',
    ]);
    expect(balances.textContent).toContain('Lo que había en cada cuenta al empezar a usar Alfolí. Entra al fondo General.');
    expect(within(balances).queryByRole('group', { name: 'Subtotal por cuenta' })).toBeNull();
  });

  describe('an entry reversed after the meeting (ticket #178)', () => {
    const december = { takenBy: { id: 'r-dic', title: 'Quincena del 31-dic-2026' } };
    const rowsWith = (laterReversal: MinutesLine['laterReversal']) => [
      line({ memberName: 'Álvarez Inventado', ...money(50_000), laterReversal }),
      line({ memberName: 'Familia Ríos Prueba', ...money(80_000) }),
    ];

    it('keeps its row, with the mark and the link to the minutes that took the reversal', () => {
      render(<MinutesBlocks sheet={{ summary, blocks: [block('TITHES', rowsWith(december), 130_000)] }} />);
      const [reversed, other] = within(region('Diezmos')).getAllByRole('listitem');

      expect(reversed.textContent).toBe('Álvarez InventadoAnulado en «Quincena del 31-dic-2026» · Ver acta$50.000Efectivo');
      const link = within(reversed).getByRole('link', { name: 'Anulado en «Quincena del 31-dic-2026» · Ver acta' });
      expect(link.getAttribute('href')).toBe('/conciliacion/r-dic');
      expect(other.textContent).toBe('Familia Ríos Prueba$80.000Efectivo');
      expect(within(region('Diezmos')).getByTestId('block-head').textContent).toContain('$130.000');
    });

    it('says it is pending while no meeting has taken the reversal, with nowhere to go', () => {
      render(<MinutesBlocks sheet={{ summary, blocks: [block('TITHES', rowsWith({ takenBy: null }), 130_000)] }} />);
      const [reversed] = within(region('Diezmos')).getAllByRole('listitem');

      expect(reversed.textContent).toBe('Álvarez InventadoAnulado · pendiente de conciliar$50.000Efectivo');
      expect(within(region('Diezmos')).queryByRole('link')).toBeNull();
    });

    it('marks an opening balance on the line of its account', () => {
      const balance = line({ type: 'OPENING_BALANCE', ...money(1_250_000), laterReversal: december });
      const opening = block('OPENING', [balance], 1_250_000, [{ accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_250_000) }]);
      render(<MinutesBlocks sheet={{ summary, blocks: [opening] }} />);

      expect(within(region('Saldos iniciales')).getByRole('listitem').textContent).toBe(
        'EfectivoAnulado en «Quincena del 31-dic-2026» · Ver acta$1.250.000',
      );
    });

    it('says which balance was reversed when the account has more than one', () => {
      const rows = [
        line({ type: 'OPENING_BALANCE', fundName: 'Diezmos', ...money(1_000_000) }),
        line({ type: 'OPENING_BALANCE', fundName: 'Ofrendas', ...money(250_000), laterReversal: { takenBy: null } }),
      ];
      const opening = block('OPENING', rows, 1_250_000, [{ accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_250_000) }]);
      render(<MinutesBlocks sheet={{ summary, blocks: [opening] }} />);

      expect(within(region('Saldos iniciales')).getByRole('listitem').textContent).toBe(
        'EfectivoSaldo de Ofrendas: $250.000Anulado · pendiente de conciliar$1.250.000',
      );
    });
  });

  it('shows nothing of a block that is not there', () => {
    render(<MinutesBlocks sheet={{ summary, blocks: [tithes] }} />);

    expect(screen.getAllByRole('region')).toHaveLength(1);
    expect(screen.queryByText('Reparto')).toBeNull();
  });
});
