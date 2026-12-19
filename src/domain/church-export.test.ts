import { describe, expect, it } from 'vitest';
import type { LedgerRow } from './ledger';
import {
  accountCells,
  auditCells,
  changesText,
  dayCell,
  downloadHeader,
  EXPORT_SHEETS,
  exportFileName,
  fundCells,
  ledgerCells,
  ledgerSheetRows,
  lineItemCells,
  memberCells,
  ministryCells,
  momentCell,
  outflowCells,
  pesosCell,
  reconciliationCells,
  totalsRows,
} from './church-export';

const ROW: LedgerRow = {
  id: 'e1',
  type: 'INCOME',
  date: '2026-12-06',
  concept: 'Diezmo',
  fundId: 'f1',
  fundName: 'General',
  incomeClass: 'TITHE',
  toFundId: null,
  accountId: 'a1',
  accountName: 'Efectivo',
  ministryId: null,
  ministryName: null,
  lineItemId: null,
  lineItemName: null,
  relatedParty: false,
  amount: 15_000_000n,
  transfer: null,
  income: 15_000_000n,
  expense: null,
  net: 15_000_000n,
  memberId: 'm1',
  memberName: 'Familia Inventada',
  anonymous: false,
  balance: 15_000_000n,
  reconciled: false,
  reversal: null,
  reversed: false,
  reversible: false,
};

describe('el nombre del archivo', () => {
  it('lleva el nombre de la iglesia y la fecha', () => {
    expect(exportFileName('Casa de Oración El Alfarero', '2026-12-18')).toBe('Casa-de-Oración-El-Alfarero-2026-12-18.xlsx');
  });

  it('quita lo que un sistema de archivos no admite', () => {
    expect(exportFileName('Iglesia: "Central" / Norte', '2026-12-18')).toBe('Iglesia-Central-Norte-2026-12-18.xlsx');
  });

  it('usa un nombre general si no queda nada', () => {
    expect(exportFileName('///', '2026-12-18')).toBe('Iglesia-2026-12-18.xlsx');
  });
});

describe('el encabezado de la descarga', () => {
  it('da el nombre tal cual y una copia sin tildes para los navegadores viejos', () => {
    expect(downloadHeader('Casa-de-Oración-2026-12-18.xlsx')).toBe(
      `attachment; filename="Casa-de-Oracion-2026-12-18.xlsx"; filename*=UTF-8''Casa-de-Oraci%C3%B3n-2026-12-18.xlsx`,
    );
  });

  it('no deja pasar comillas ni saltos de línea', () => {
    expect(downloadHeader('A"b\nc.xlsx')).toBe(`attachment; filename="A_b_c.xlsx"; filename*=UTF-8''A%22b%0Ac.xlsx`);
  });
});

describe('los montos', () => {
  it('pasan de centavos a un número de pesos', () => {
    expect(pesosCell(15_000_000n)).toBe(150000);
    expect(pesosCell(-8_000_050n)).toBe(-80000.5);
    expect(pesosCell(0n)).toBe(0);
  });

  it('suman lo mismo que los centavos', () => {
    const cents = [10_000_001n, 5_000_099n, -3_333_333n];
    const sum = cents.reduce((total, amount) => total + amount, 0n);

    expect(Math.round(cents.map(pesosCell).reduce((total, amount) => total + amount, 0) * 100)).toBe(Number(sum));
  });
});

describe('las fechas', () => {
  it('un día queda en la medianoche UTC de ese día', () => {
    expect(dayCell('2026-12-06').toISOString()).toBe('2026-12-06T00:00:00.000Z');
  });

  it('una hora queda como se lee en Bogotá', () => {
    expect(momentCell(new Date('2026-12-07T02:30:00Z')).toISOString()).toBe('2026-12-06T21:30:00.000Z');
  });
});

describe('las hojas', () => {
  it('van en este orden, con encabezados en español y sin repetirse', () => {
    expect(EXPORT_SHEETS.map((sheet) => sheet.name)).toEqual([
      'Libro',
      'Miembros',
      'Fondos',
      'Ministerios',
      'Rubros',
      'Cuentas',
      'Conciliaciones',
      'Salidas',
      'Totales',
      'Bitácora',
    ]);
    for (const sheet of EXPORT_SHEETS) {
      const headers = sheet.columns.map((column) => column.header);
      expect(new Set(headers).size).toBe(headers.length);
      expect(headers.every(Boolean)).toBe(true);
    }
  });

  it('cada fila trae una celda por columna', () => {
    const [ledger, members, funds, ministries, lineItems, accounts, reconciliations, outflows, , audit] = EXPORT_SHEETS.map(
      (sheet) => sheet.columns.length,
    );
    const at = new Date('2026-12-07T02:30:00Z');

    expect(ledgerCells(ROW)).toHaveLength(ledger);
    expect(memberCells({ name: 'Rosa', type: 'PERSON', active: true, claimSince: null })).toHaveLength(members);
    expect(fundCells({ name: 'Misiones', kind: 'REGULAR', active: true, restricted: false, balance: 0n })).toHaveLength(funds);
    expect(ministryCells({ name: 'Alabanza', kind: 'PRAISE', active: true })).toHaveLength(ministries);
    expect(
      lineItemCells({ name: 'Luz', type: 'PAYMENT', kind: 'REGULAR', ministryName: null, toFundName: null, active: true }),
    ).toHaveLength(lineItems);
    expect(accountCells({ name: 'Efectivo', kind: 'CASH', active: true, balance: 0n })).toHaveLength(accounts);
    expect(
      reconciliationCells({
        title: 'Quincena',
        status: 'OPEN',
        fortnight: '2026-12-15',
        meetingDate: '2026-12-16',
        openedAt: at,
        openedBy: 'Tesorero',
        closedAt: null,
        closedBy: null,
        countedCash: null,
        titheTransfer: null,
        attendees: [],
      }),
    ).toHaveLength(reconciliations);
    expect(outflowCells({ fundName: 'Misiones', date: '2026-12-06', concept: 'Pasaje', amount: 100n, recordedAt: at, recordedBy: 'Tesorero' })).toHaveLength(outflows);
    expect(
      auditCells({ at, who: { name: 'Tesorero', role: 'TREASURER' }, label: { badge: 'Registró un ingreso' }, what: 'Diezmo', changes: [], reversal: null }),
    ).toHaveLength(audit);
  });
});

describe('la hoja Libro', () => {
  const MOVE: LedgerRow = {
    ...ROW,
    type: 'FUND_TRANSFER',
    concept: 'Traslado a Misiones',
    incomeClass: undefined,
    toFundId: 'f2',
    income: null,
    net: 0n,
    transfer: { toFundName: 'Misiones', toAccountId: null, toAccountName: null },
  };

  it('un traslado a un fondo sale en dos líneas: el gasto en el fondo de origen y el ingreso en el de destino', () => {
    const lines = ledgerSheetRows(MOVE);

    expect(lines.map((cells) => [cells[1], cells[3], cells[4], cells[9], cells[10], cells[11]])).toEqual([
      ['Traslado a un fondo', 'General', 'Efectivo', null, 150000, -150000],
      ['Traslado a un fondo', 'Misiones', 'Efectivo', 150000, null, 150000],
    ]);
    expect(lines.every((cells) => cells.length === EXPORT_SHEETS[0].columns.length)).toBe(true);
    expect(lines.map((cells) => cells[5])).toEqual(['Misiones', null]);
  });

  it('un traslado entre cuentas sale con el gasto en la cuenta de origen y el ingreso en la de destino', () => {
    const lines = ledgerSheetRows({
      ...MOVE,
      type: 'ACCOUNT_TRANSFER',
      toFundId: null,
      transfer: { toFundName: null, toAccountId: 'a2', toAccountName: 'Nequi' },
    });

    expect(lines.map((cells) => [cells[3], cells[4], cells[9], cells[10], cells[11]])).toEqual([
      ['General', 'Efectivo', null, 150000, -150000],
      ['General', 'Nequi', 150000, null, 150000],
    ]);
  });

  it('un movimiento que no es traslado sale en una sola línea, igual que antes', () => {
    expect(ledgerSheetRows(ROW)).toEqual([ledgerCells(ROW)]);
  });

  it('la suma del Neto de las líneas es la del Libro: los traslados suman cero', () => {
    const net = (row: LedgerRow) => ledgerSheetRows(row).reduce((sum, cells) => sum + Number(cells[11]), 0);

    expect(net(MOVE)).toBe(0);
    expect(net(ROW)).toBe(150000);
  });

  it('un diezmo pendiente trae su monto como número y sin marca de anulación', () => {
    expect(ledgerCells(ROW)).toEqual([
      dayCell('2026-12-06'),
      'Diezmo',
      'Diezmo',
      'General',
      'Efectivo',
      null,
      null,
      null,
      'Familia Inventada',
      150000,
      null,
      150000,
      'Pendiente',
      null,
      null,
      null,
    ]);
  });

  it('un gasto va con su monto en Gasto y en negativo en Neto', () => {
    const cells = ledgerCells({
      ...ROW,
      type: 'EXPENSE',
      incomeClass: undefined,
      memberName: null,
      ministryName: 'Alabanza',
      lineItemName: 'Luz',
      income: null,
      expense: 4_000_000n,
      net: -4_000_000n,
      reconciled: true,
      relatedParty: true,
    });

    expect(cells[1]).toBe('Gasto');
    expect(cells.slice(6, 8)).toEqual(['Alabanza', 'Luz']);
    expect(cells.slice(9, 13)).toEqual([null, 40000, -40000, 'Conciliado']);
    expect(cells[15]).toBe('Sí');
  });

  it('marca el movimiento anulado después y la anulación con su motivo', () => {
    expect(ledgerCells({ ...ROW, reconciled: true, reversed: true })[13]).toBe('Anulado después');

    const reversal = ledgerCells({
      ...ROW,
      type: 'REVERSAL',
      reconciled: false,
      income: null,
      expense: 15_000_000n,
      net: -15_000_000n,
      reversal: { reason: 'Se registró dos veces' },
    });

    expect(reversal[1]).toBe('Anulación');
    expect(reversal.slice(13, 15)).toEqual(['Anulación', 'Se registró dos veces']);
  });

  it('un traslado dice hacia dónde va', () => {
    const toFund = ledgerCells({
      ...ROW,
      type: 'FUND_TRANSFER',
      incomeClass: undefined,
      income: null,
      net: 0n,
      transfer: { toFundName: 'Misiones', toAccountId: null, toAccountName: null },
    });
    const toAccount = ledgerCells({
      ...ROW,
      type: 'ACCOUNT_TRANSFER',
      incomeClass: undefined,
      income: null,
      net: 0n,
      transfer: { toFundName: null, toAccountId: 'a2', toAccountName: 'Nequi' },
    });

    expect([toFund[1], toFund[5], toFund[11]]).toEqual(['Traslado a un fondo', 'Misiones', -150000]);
    expect([toAccount[1], toAccount[5]]).toEqual(['Traslado entre cuentas', 'Nequi']);
  });

  it('un saldo inicial se llama así y un diezmo anónimo no trae miembro', () => {
    expect(ledgerCells({ ...ROW, type: 'OPENING_BALANCE', incomeClass: undefined, income: null })[1]).toBe('Saldo inicial');
    expect(ledgerCells({ ...ROW, anonymous: true, memberName: null })[1]).toBe('Diezmo anónimo');
  });
});

describe('las demás hojas', () => {
  it('Miembros dice el tipo, el estado y desde cuándo hay un reclamo', () => {
    expect(memberCells({ name: 'Familia Rincón', type: 'FAMILY', active: false, claimSince: '2026-12-12' })).toEqual([
      'Familia Rincón',
      'Familia',
      'Inactivo',
      dayCell('2026-12-12'),
    ]);
  });

  it('Fondos trae el tipo, si es restringido y el saldo en pesos', () => {
    expect(fundCells({ name: 'General', kind: 'GENERAL', active: true, restricted: false, balance: 25_000_000n })).toEqual([
      'General',
      'General',
      'Activo',
      'No',
      250000,
    ]);
    expect(fundCells({ name: 'Misiones', kind: 'REGULAR', active: true, restricted: true, balance: -100n })[3]).toBe('Sí');
  });

  it('Ministerios, Rubros y Cuentas llevan sus tipos en español', () => {
    expect(ministryCells({ name: 'Alabanza', kind: 'PRAISE', active: true })).toEqual(['Alabanza', 'Alabanzas', 'Activo']);
    expect(
      lineItemCells({ name: 'Ayuda a Misiones', type: 'TRANSFER', kind: 'PAYROLL', ministryName: 'Alabanza', toFundName: 'Misiones', active: false }),
    ).toEqual(['Ayuda a Misiones', 'Traslado a un fondo', 'Nómina', 'Alabanza', 'Misiones', 'Inactivo']);
    expect(accountCells({ name: 'Efectivo', kind: 'CASH', active: true, balance: 1_050n })).toEqual(['Efectivo', 'Efectivo', 'Activo', 10.5]);
    expect(accountCells({ name: 'Nequi', kind: 'REGULAR', active: true, balance: 0n })[1]).toBe('Cuenta');
  });

  it('Conciliaciones trae las horas de Bogotá y los presentes', () => {
    expect(
      reconciliationCells({
        title: 'Quincena del 15 de diciembre',
        status: 'CLOSED',
        fortnight: '2026-12-15',
        meetingDate: '2026-12-16',
        openedAt: new Date('2026-12-16T15:00:00Z'),
        openedBy: 'Tesorero Inventado',
        closedAt: new Date('2026-12-17T02:10:00Z'),
        closedBy: 'Tesorero Inventado',
        countedCash: 5_000_000n,
        titheTransfer: 1_500_000n,
        attendees: ['Tesorero Inventado', 'Pastor Inventado'],
      }),
    ).toEqual([
      'Quincena del 15 de diciembre',
      'Cerrada',
      dayCell('2026-12-15'),
      dayCell('2026-12-16'),
      new Date('2026-12-16T10:00:00Z'),
      'Tesorero Inventado',
      new Date('2026-12-16T21:10:00Z'),
      'Tesorero Inventado',
      50000,
      15000,
      'Tesorero Inventado, Pastor Inventado',
    ]);
  });

  it('Salidas trae el fondo, el monto y quién la registró', () => {
    expect(
      outflowCells({
        fundName: 'Misiones',
        date: '2026-12-06',
        concept: 'Pasajes',
        amount: 8_000_000n,
        recordedAt: new Date('2026-12-06T20:00:00Z'),
        recordedBy: 'Tesorero Inventado',
      }),
    ).toEqual(['Misiones', dayCell('2026-12-06'), 'Pasajes', 80000, new Date('2026-12-06T15:00:00Z'), 'Tesorero Inventado']);
  });
});

describe('la hoja Bitácora', () => {
  const at = new Date('2026-12-07T02:30:00Z');

  it('cuenta los cambios con las mismas palabras de la pantalla', () => {
    const changes = [
      { field: 'Monto', before: '$100.000', after: '$150.000' },
      { field: 'Concepto', before: null, after: 'Diezmo' },
      { field: 'Nota', before: 'Vieja', after: null },
    ];

    expect(changesText(changes)).toBe('Monto: $100.000 → $150.000; Concepto: — → Diezmo; Nota: Vieja → —');
    expect(changesText([])).toBe('');
  });

  it('trae la hora de Bogotá, quién, su rol y qué hizo', () => {
    expect(
      auditCells({
        at,
        who: { name: 'Pastor Inventado', role: 'PASTOR' },
        label: { badge: 'Registró un ingreso' },
        what: 'Diezmo · Familia Inventada',
        changes: [{ field: 'Monto', before: null, after: '$150.000' }],
        reversal: null,
      }),
    ).toEqual([new Date('2026-12-06T21:30:00Z'), 'Pastor Inventado', 'Pastor', 'Registró un ingreso', 'Diezmo · Familia Inventada', 'Monto: — → $150.000']);
  });

  it('una anulación cuenta el monto y el motivo, y quien ya no está no trae rol', () => {
    const cells = auditCells({
      at,
      who: { name: 'Ya no existe', role: null },
      label: { badge: 'Anuló un ingreso' },
      what: 'Diezmo',
      changes: [],
      reversal: [{ field: 'Motivo de la anulación', before: null, after: 'Duplicado' }],
    });

    expect(cells[2]).toBeNull();
    expect(cells[5]).toBe('Motivo de la anulación: — → Duplicado');
  });
});

describe('la hoja Totales', () => {
  it('dice cómo se llega a la suma del Neto del Libro: saldo de los fondos más salidas', () => {
    expect(totalsRows({ funds: 90_000_00n, outflows: 6_000_000n, book: 15_000_000n })).toEqual([
      ['Saldo de los fondos', 90000],
      ['Salidas de los fondos', 60000],
      ['Suma de la columna Neto del Libro', 150000],
    ]);
  });

  it('cada fila trae una celda por columna', () => {
    const [, , , , , , , , totals] = EXPORT_SHEETS;

    expect(totalsRows({ funds: 0n, outflows: 0n, book: 0n }).every((cells) => cells.length === totals.columns.length)).toBe(true);
  });
});
