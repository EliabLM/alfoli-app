import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MinutesBlock, MinutesSheet } from '@/domain/minutes';
import type { MinutesLine } from '@/server/treasury';
import { MinutesControl } from './minutes-control';
import { MinutesPrintSheet, type MinutesPrintSheetProps } from './minutes-print-sheet';
import { MinutesBlocks, MinutesSummary } from './minutes-sheet';

afterEach(cleanup);

const pesos = (amount: number) => BigInt(amount) * 100n;
const money = (amount: number) => ({ amount: pesos(Math.abs(amount)), net: pesos(amount) });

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
const block = (kind: MinutesBlock['kind'], rows: MinutesLine[], subtotal: number, byAccount: MinutesBlock['byAccount'] = []) => ({
  kind,
  rows,
  subtotal: pesos(subtotal),
  byAccount,
});

const sheet: MinutesSheet<MinutesLine> = {
  summary: {
    tithes: pesos(15_024_000),
    offerings: pesos(781_000),
    fortnight: pesos(15_805_000),
    previous: 0n,
    total: pesos(15_805_000),
    distributed: pesos(14_202_000),
    left: pesos(1_603_000),
  },
  blocks: [
    block(
      'TITHES',
      [
        line({ memberName: 'Familia Ríos Prueba', ...money(14_024_000), earlier: true, date: '2026-11-02' }),
        line({ anonymous: true, ...money(1_000_000), accountId: 'a-np', accountName: 'Nequi del pastor' }),
      ],
      15_024_000,
      [
        { accountId: 'a-ef', name: 'Efectivo', amount: pesos(14_024_000) },
        { accountId: 'a-np', name: 'Nequi del pastor', amount: pesos(1_000_000) },
      ],
    ),
    block('OFFERINGS', [line({ concept: 'Ofrenda del culto', ...money(781_000) })], 781_000),
    block('DISTRIBUTION', [line({ type: 'EXPENSE', concept: 'Pastor principal', lineItemName: 'Nómina', ...money(-14_202_000) })], 14_202_000),
    block(
      'OTHER_EXPENSES',
      [line({ type: 'EXPENSE', concept: 'Compra de bombillos', ministryName: 'Administración', date: '2026-11-25', ...money(-45_000) })],
      -45_000,
    ),
  ],
  distribution: null,
  control: {
    accounts: [
      {
        accountId: 'a-ef',
        name: 'Efectivo',
        kind: 'CASH',
        active: true,
        expected: pesos(1_558_000),
        real: pesos(1_538_000),
        difference: -pesos(20_000),
        note: 'Falta un recibo',
      },
      {
        accountId: 'a-np',
        name: 'Nequi del pastor',
        kind: 'REGULAR',
        active: true,
        expected: pesos(1_000_000),
        real: null,
        difference: null,
        note: null,
      },
    ],
    countedCash: {
      counted: pesos(1_476_000),
      registered: pesos(1_466_000),
      envelopes: pesos(1_466_000),
      offerings: 0n,
      others: { total: 0n, names: [] },
      reversals: 0n,
      difference: pesos(10_000),
      status: 'MISSING',
    },
  },
};

const attendee = (n: number, role: 'TREASURER' | 'PASTOR', name: string) => ({ userId: `u-${n}`, name, role });

const props: MinutesPrintSheetProps = {
  churchName: 'Iglesia Inventada',
  title: 'Acta · Quincena del 30-nov-2026',
  subtitle: 'Reunión del 6-dic-2026 · 5 movimientos',
  printedOn: '8-dic-2026',
  minutes: {
    opening: false,
    attendees: [attendee(1, 'TREASURER', 'Rosa Tesorera'), attendee(2, 'PASTOR', 'Samuel Inventado')],
    sheet,
  },
};

const page = () => screen.getByRole('article', { name: 'Hoja de impresión' });
const part = (name: string) => within(page()).getByRole('region', { name });
const cells = (row: Element) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent);
const rows = (name: string) => within(part(name)).getAllByRole('row').map(cells);
const amounts = (element: Element) => element.textContent!.match(/−?\$\d{1,3}(\.\d{3})*/g) ?? [];

describe('MinutesPrintSheet', () => {
  it('starts with the church, the title and the meeting', () => {
    render(<MinutesPrintSheet {...props} />);

    expect(within(page()).getByRole('banner').textContent).toBe(
      'Iglesia InventadaActa · Quincena del 30-nov-2026Reunión del 6-dic-2026 · 5 movimientos',
    );
  });

  it('reads the summary of the fortnight and who was there', () => {
    render(<MinutesPrintSheet {...props} />);

    expect(rows('Resumen de la quincena')).toEqual([
      ['Diezmos', '$15.024.000'],
      ['Ofrendas', '$781.000'],
      ['Total quincena', '$15.805.000'],
      ['Saldo anterior', '$0'],
      ['Total', '$15.805.000'],
      ['Repartido', '−$14.202.000'],
      ['Queda', '$1.603.000'],
    ]);
    expect(rows('Presentes')).toEqual([
      ['Rosa Tesorera', 'Tesorero'],
      ['Samuel Inventado', 'Pastor'],
    ]);
  });

  it('reads each block as a table with its subtotal, the marks between parentheses', () => {
    render(<MinutesPrintSheet {...props} />);

    expect(within(part('Diezmos')).getByTestId('print-block-head').textContent).toBe('Diezmos · 2 diezmos$15.024.000');
    expect(rows('Diezmos')).toEqual([
      ['Familia Ríos Prueba (Fecha anterior · 2-nov-2026)', 'Efectivo', '$14.024.000'],
      ['Anónimo', 'Nequi del pastor', '$1.000.000'],
    ]);
    expect(part('Diezmos').textContent).toContain('Por cuenta: Efectivo $14.024.000Nequi del pastor $1.000.000');
    expect(rows('Otros gastos')).toEqual([['Compra de bombillos · Administración · 25-nov-2026', 'Efectivo', '−$45.000']]);
    expect(part('Reparto').textContent).toContain('Total repartido $14.202.000 · Queda $1.603.000');
  });

  it('reads a distribution its closing passed to the book part by part, with what is left in each account (issue 165)', () => {
    const passed = block(
      'DISTRIBUTION',
      [
        line({ type: 'EXPENSE', concept: 'Pastor Samuel Ortiz', lineItemName: 'Nómina', ...money(-1_800_000), distribution: true, distributionLine: { id: 'l-1', position: 0, part: 0 } }),
        line({
          type: 'EXPENSE',
          concept: 'Pastor Samuel Ortiz',
          lineItemName: 'Nómina',
          accountName: 'Nequi del tesorero',
          ...money(-1_200_000),
          distribution: true,
          distributionLine: { id: 'l-1', position: 0, part: 1 },
        }),
      ],
      3_000_000,
    );
    const distribution = {
      available: pesos(4_000_000),
      distributed: pesos(3_000_000),
      left: pesos(1_000_000),
      overdrafts: [],
      accounts: [
        { accountId: 'a-ef', name: 'Efectivo', available: pesos(2_500_000), distributed: pesos(1_800_000), left: pesos(700_000) },
        { accountId: 'a-nt', name: 'Nequi del tesorero', available: pesos(1_500_000), distributed: pesos(1_200_000), left: pesos(300_000) },
      ],
    };
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [passed], distribution } }} />);

    expect(rows('Reparto')).toEqual([
      ['Pastor Samuel Ortiz · Nómina · Pago', 'Efectivo', '$1.800.000'],
      ['', 'Nequi del tesorero', '$1.200.000'],
    ]);
    expect(part('Reparto').textContent).toContain('Disponible $4.000.000 · Total repartido $3.000.000 · Queda $1.000.000');
    expect(part('Reparto').textContent).toContain('Queda en Efectivo $700.000 · Queda en Nequi del tesorero $300.000');
  });

  it('starts a line of the distribution at its first row on paper too, even after parts in zero (issue 165)', () => {
    const onlyNequi = line({
      type: 'EXPENSE',
      concept: 'Pastor Samuel Ortiz',
      lineItemName: 'Nómina',
      accountName: 'Nequi del tesorero',
      ...money(-1_200_000),
      distribution: true,
      distributionLine: { id: 'l-1', position: 0, part: 1 },
    });
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [block('DISTRIBUTION', [onlyNequi], 1_200_000)] } }} />);

    expect(rows('Reparto')).toEqual([['Pastor Samuel Ortiz · Nómina · Pago', 'Nequi del tesorero', '$1.200.000']]);
  });

  it('names what a reversal undoes, without repeating that it is one (issue #210)', () => {
    const reversal = line({
      type: 'REVERSAL',
      reversedType: 'EXPENSE',
      concept: 'Anulación: Compra de escobas',
      reversal: { reason: 'se registró dos veces' },
      reverses: { title: 'Quincena del 15-nov-2026' },
      ...money(40_000),
    });
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [block('REVERSALS', [reversal], 40_000)] } }} />);

    expect(rows('Anulaciones')).toEqual([
      ['Anula «Compra de escobas» (se registró dos veces) · Movimiento de «Quincena del 15-nov-2026»', 'Efectivo', '$40.000'],
    ]);
  });

  it('names who gave the tithe a reversal undoes, or that nobody is identified (issue #212)', () => {
    const reversal = (concept: string, who: Partial<MinutesLine>) =>
      line({ type: 'REVERSAL', reversedType: 'INCOME', concept, ...who, ...money(-40_000) });
    const rows_ = [
      reversal('Anulación: Diezmo', { memberName: 'Familia Ríos Prueba' }),
      reversal('Anulación: Diezmo anónimo', { anonymous: true }),
    ];
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [block('REVERSALS', rows_, -80_000)] } }} />);

    expect(rows('Anulaciones').map(([name]) => name)).toEqual(['Anula «Diezmo · Familia Ríos Prueba»', 'Anula «Diezmo · Anónimo»']);
  });

  it('writes the name of the member next to an offering that has one, and nothing else on the one that has none (issue 360)', () => {
    const rows_ = [
      line({ concept: 'Ofrenda', memberName: 'Familia Ríos Prueba', ...money(150_000) }),
      line({ concept: 'Ofrenda del culto', ...money(631_000) }),
    ];
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [block('OFFERINGS', rows_, 781_000)] } }} />);

    expect(rows('Ofrendas').map(([name, account, amount]) => [name, account, amount])).toEqual([
      ['Ofrenda · Familia Ríos Prueba', 'Efectivo', '$150.000'],
      ['Ofrenda del culto', 'Efectivo', '$631.000'],
    ]);
  });

  it('says between parentheses what was reversed after the meeting, with no link on paper', () => {
    const rows_ = [
      line({ concept: 'Ofrenda repetida', laterReversal: { takenBy: { id: 'dec', title: 'Quincena del 31-dic-2026' } } }),
      line({ concept: 'Ofrenda dudosa', laterReversal: { takenBy: null } }),
    ];
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [block('OFFERINGS', rows_, 2_000)] } }} />);

    expect(rows('Ofrendas').map(([name]) => name)).toEqual([
      'Ofrenda repetida (Anulado en «Quincena del 31-dic-2026»)',
      'Ofrenda dudosa (Anulado · pendiente de conciliar)',
    ]);
    expect(within(page()).queryByRole('link')).toBeNull();
  });

  it('on the opening balances, says which balance of an account was reversed', () => {
    const balance = (fundName: string, amount: number, reversed: boolean) =>
      line({ type: 'OPENING_BALANCE', fundName, ...money(amount), laterReversal: reversed ? { takenBy: null } : null });
    const one = block('OPENING', [balance('Ofrendas', 1_000, true)], 1_000, [{ accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_000) }]);
    const two = block('OPENING', [balance('Diezmos', 2_000, true), balance('Ofrendas', 1_000, false)], 3_000, [
      { accountId: 'a-ef', name: 'Efectivo', amount: pesos(3_000) },
    ]);
    const opening = (blocks: MinutesSheet<MinutesLine>['blocks']) => (
      <MinutesPrintSheet {...props} minutes={{ ...props.minutes, opening: true, sheet: { ...sheet, blocks, control: null } }} />
    );
    const view = render(opening([one]));
    expect(rows('Saldos iniciales')[0][0]).toBe('Efectivo (Anulado · pendiente de conciliar)');

    view.rerender(opening([two]));
    expect(rows('Saldos iniciales')[0][0]).toBe('Efectivo · Saldo de Diezmos: $2.000 (Anulado · pendiente de conciliar)');
  });

  it('reads the control as a table, with the note under its account and the counted cash last', () => {
    render(<MinutesPrintSheet {...props} />);

    expect(rows('Control')).toEqual([
      ['Cuenta', 'Según el libro', 'Plata real', 'Diferencia'],
      ['EfectivoNota: Falta un recibo', '$1.558.000', '$1.538.000', 'Falta $20.000'],
      ['Nequi del pastor', '$1.000.000', 'Sin anotar', 'Sin anotar'],
      ['Efectivo contado', '$1.466.000', '$1.476.000', 'Faltan $10.000 por registrar'],
    ]);
  });

  it('has the same figures as the screen: what was already closed reads the same', () => {
    const screenView = render(
      <>
        <MinutesSummary summary={sheet.summary} />
        <MinutesBlocks sheet={sheet} />
        <MinutesControl control={sheet.control!} />
      </>,
    );
    const onScreen = new Set(amounts(screenView.container));
    cleanup();
    render(<MinutesPrintSheet {...props} />);

    expect(new Set(amounts(page()))).toEqual(onScreen);
  });

  it('ends with three places to sign by hand and the line of personal data', () => {
    render(<MinutesPrintSheet {...props} />);

    expect(within(part('Firmas')).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'FirmaNombre · Tesorero',
      'FirmaNombre · Pastor',
      'FirmaNombre · cargo',
    ]);
    expect(within(page()).getByRole('contentinfo').textContent).toBe(
      'Documento interno de la iglesia: contiene datos personales.Iglesia Inventada · impresa el 8-dic-2026',
    );
  });

  it('has a place for each of those present when they are more than three', () => {
    const attendees = [1, 2, 3, 4].map((n) => attendee(n, n === 1 ? 'TREASURER' : 'PASTOR', `Persona ${n}`));
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, attendees }} />);

    expect(within(part('Firmas')).getAllByRole('listitem')).toHaveLength(4);
  });

  it('on the opening one, reads the balances by account, with neither summary nor control', () => {
    const opening = block('OPENING', [line({ type: 'OPENING_BALANCE' })], 3_590_000, [
      { accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_250_000) },
      {
        accountId: 'a-np',
        name: 'Nequi del pastor',
        amount: pesos(2_340_000),
        check: { ...sheet.control!.accounts[0], real: pesos(2_320_000), difference: -pesos(20_000) },
      },
    ]);
    render(
      <MinutesPrintSheet
        {...props}
        title="Acta de apertura"
        minutes={{ ...props.minutes, opening: true, sheet: { ...sheet, blocks: [opening], control: null } }}
      />,
    );

    expect(within(page()).queryByRole('region', { name: 'Resumen de la quincena' })).toBeNull();
    expect(within(page()).queryByRole('region', { name: 'Control' })).toBeNull();
    expect(rows('Saldos iniciales')).toEqual([
      ['Efectivo', '$1.250.000'],
      ['Nequi del pastor · Plata real $2.320.000 · Falta $20.000 · Nota: Falta un recibo', '$2.340.000'],
    ]);
    expect(page().textContent).toContain('Lo que había en cada cuenta al empezar a usar Alfolí. Entra al fondo General.');
  });

  it('says so when the reconciliation took nothing', () => {
    render(<MinutesPrintSheet {...props} minutes={{ ...props.minutes, sheet: { ...sheet, blocks: [] } }} />);

    expect(page().textContent).toContain('Esta conciliación no se llevó movimientos.');
  });
});
