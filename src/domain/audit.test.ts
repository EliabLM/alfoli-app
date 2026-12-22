import { describe, expect, it } from 'vitest';
import { describeAction, describeChanges, describeReversal, offlineNote, openingSnapshot, summarizeChanges } from './audit';

describe('describeAction', () => {
  it('names an entry by its type, so an income and an expense do not read the same', () => {
    expect(describeAction({ action: 'entry.created', after: { type: 'INCOME' } })).toMatchObject({
      sentence: 'registró un ingreso',
      badge: 'Registró un ingreso',
      title: 'Ingreso registrado',
      tone: 'create',
    });
    expect(describeAction({ action: 'entry.updated', before: { type: 'EXPENSE' }, after: { type: 'EXPENSE' } })).toMatchObject({
      sentence: 'editó un gasto',
      title: 'Gasto editado',
      tone: 'edit',
    });
    expect(describeAction({ action: 'entry.deleted', before: { type: 'FUND_TRANSFER' } })).toMatchObject({
      sentence: 'borró un traslado entre fondos',
      title: 'Traslado entre fondos borrado',
    });
    for (const type of ['ACCOUNT_TRANSFER', 'CHANNEL_TRANSFER']) {
      expect(describeAction({ action: 'entry.created', after: { type } }).sentence).toBe('registró un traslado entre cuentas');
      expect(describeChanges(null, { type }, {})).toEqual([{ field: 'Tipo', before: null, after: 'Traslado entre cuentas' }]);
    }
  });

  it('gives a label in Spanish to every action the treasury service writes', () => {
    const written = [
      'church.created',
      'privacy.accepted',
      'legal.accepted',
      'church.detailsChanged',
      'church.exported',
      'church.tableDownloaded',
      'church.legendDownloaded',
      'church.firstStepsClosed',
      'fund.created', 'fund.renamed', 'fund.activated', 'fund.deactivated', 'fund.restricted', 'fund.unrestricted', 'fund.deleted',
      'ministry.created', 'ministry.renamed', 'ministry.activated', 'ministry.deactivated', 'ministry.deleted',
      'lineItem.created', 'lineItem.renamed', 'lineItem.activated', 'lineItem.deactivated', 'lineItem.deleted',
      'member.created', 'member.updated', 'member.activated', 'member.deactivated', 'member.claimSet', 'member.claimCleared',
      'invitation.created', 'invitation.resent', 'invitation.accepted',
      'reconciliation.opened', 'reconciliation.closed', 'reconciliation.realMoneyNoted',
      'reconciliation.titheTransferAdjusted', 'reconciliation.countedCashNoted',
      'reconciliation.attendeesNoted', 'reconciliation.joined', 'reconciliation.changeOverwritten',
      'reconciliation.distributionLineAdded', 'reconciliation.distributionLineChanged', 'reconciliation.distributionLineRemoved',
      'user.passwordChanged',
      'user.passwordReset',
      'user.nameChanged',
    ];
    for (const action of written) {
      const label = describeAction({ action });
      expect(label.sentence, action).not.toMatch(/[._]|hizo un cambio/i);
      expect(label.title, action).not.toBe('Cambio registrado');
    }
    expect(describeAction({ action: 'member.deactivated' }).sentence).toBe('desactivó un miembro');
    expect(describeAction({ action: 'member.claimSet' })).toMatchObject({
      sentence: 'marcó un miembro con reclamo en trámite',
      title: 'Reclamo en trámite marcado',
      tone: 'edit',
      icon: 'user',
    });
    expect(describeAction({ action: 'member.claimCleared' })).toMatchObject({
      sentence: 'quitó el reclamo en trámite de un miembro',
      title: 'Reclamo en trámite quitado',
      tone: 'edit',
      icon: 'user',
    });
    expect(describeAction({ action: 'lineItem.renamed' }).sentence).toBe('renombró un rubro');
    expect(describeAction({ action: 'invitation.created' }).sentence).toBe('invitó a un pastor');
    expect(describeAction({ action: 'reconciliation.closed' }).sentence).toBe('cerró una conciliación');
  });

  it('marks a reversal as void, and an action it does not know as a plain change', () => {
    expect(describeAction({ action: 'entry.reversed', after: { type: 'EXPENSE' } })).toMatchObject({
      sentence: 'anuló un gasto',
      tone: 'void',
    });
    expect(describeAction({ action: 'thing.exploded' })).toMatchObject({
      sentence: 'hizo un cambio',
      title: 'Cambio registrado',
      tone: 'other',
    });
  });
});

describe('an outflow of a fund in the log (issue 170)', () => {
  it('reads as recording, editing or deleting a Salida', () => {
    expect(describeAction({ action: 'outflow.created', after: { type: 'OUTFLOW' } })).toMatchObject({
      sentence: 'registró una salida',
      badge: 'Registró una salida',
      title: 'Salida registrada',
      tone: 'create',
      icon: 'money',
    });
    expect(describeAction({ action: 'outflow.updated', before: { type: 'OUTFLOW' }, after: { type: 'OUTFLOW' } })).toMatchObject({
      sentence: 'editó una salida',
      title: 'Salida editada',
      tone: 'edit',
    });
    expect(describeAction({ action: 'outflow.deleted', before: { type: 'OUTFLOW' } })).toMatchObject({
      sentence: 'borró una salida',
      title: 'Salida borrada',
      tone: 'void',
    });
  });

  it('shows the before and the after with its fund, date, concept and amount', () => {
    const before = { type: 'OUTFLOW', fundId: 'f-dd', date: '2026-12-05', concept: 'Baterista', amount: '80000.00' };
    expect(describeChanges(null, before, { 'f-dd': 'Diezmo de diezmos' })).toEqual([
      { field: 'Tipo', before: null, after: 'Salida' },
      { field: 'Fondo', before: null, after: 'Diezmo de diezmos' },
      { field: 'Fecha', before: null, after: '5-dic-2026' },
      { field: 'Concepto', before: null, after: 'Baterista' },
      { field: 'Monto', before: null, after: '$80.000' },
    ]);
    expect(describeChanges(before, { ...before, amount: '90000.00' }, {})).toEqual([{ field: 'Monto', before: '$80.000', after: '$90.000' }]);
  });
});

describe('a line of the distribution in the log (issue 164)', () => {
  const names = { r1: 'Arriendo', a1: 'Efectivo', a2: 'Nequi del pastor', mi1: 'Administración' };
  const line = { lineId: 'l1', lineItemId: 'r1', concept: 'Arriendo del templo', ministryId: 'mi1', accountId: 'a1', amount: '1200000.00' };

  it('reads as adding, changing or removing a line of the distribution', () => {
    expect(describeAction({ action: 'reconciliation.distributionLineAdded', after: line })).toMatchObject({
      sentence: 'agregó una línea al reparto',
      title: 'Línea del reparto agregada',
      tone: 'create',
    });
    expect(describeAction({ action: 'reconciliation.distributionLineChanged', before: line, after: line })).toMatchObject({
      sentence: 'cambió una línea del reparto',
      title: 'Línea del reparto cambiada',
      tone: 'edit',
    });
    expect(describeAction({ action: 'reconciliation.distributionLineRemoved', before: line })).toMatchObject({
      sentence: 'quitó una línea del reparto',
      title: 'Línea del reparto quitada',
      tone: 'void',
    });
  });

  it('says the line item of the line even when only its amount or account changed', () => {
    expect(describeChanges(line, { ...line, accountId: 'a2', amount: '1600000.00' }, names)).toEqual([
      { field: 'Rubro', before: 'Arriendo', after: 'Arriendo' },
      { field: 'Cuenta', before: 'Efectivo', after: 'Nequi del pastor' },
      { field: 'Monto', before: '$1.200.000', after: '$1.600.000' },
    ]);
    expect(describeChanges(null, line, names)).toEqual([
      { field: 'Rubro', before: null, after: 'Arriendo' },
      { field: 'Concepto', before: null, after: 'Arriendo del templo' },
      { field: 'Ministerio', before: null, after: 'Administración' },
      { field: 'Cuenta', before: null, after: 'Efectivo' },
      { field: 'Monto', before: null, after: '$1.200.000' },
    ]);
  });

  it('writes the parts of a divided line with their accounts', () => {
    const parts = [
      { accountId: 'a1', amount: '1800000.00' },
      { accountId: 'a2', amount: '1200000.00' },
    ];
    expect(describeChanges(null, { lineId: 'l1', lineItemId: 'r1', parts }, names)).toEqual([
      { field: 'Rubro', before: null, after: 'Arriendo' },
      { field: 'Cuentas y montos', before: null, after: 'Efectivo $1.800.000 + Nequi del pastor $1.200.000' },
    ]);
  });
});

describe('describeChanges', () => {
  const names = { f1: 'Ofrendas', f2: 'Protemplo', m1: 'Familia Rincón Ortega', mi1: 'Administración' };

  it('lists only what changed, with the Design words and the ids resolved to names', () => {
    const before = { type: 'INCOME', date: '2026-12-13', concept: 'Diezmo', amount: '350000.00', fundId: 'f1', channel: 'CASH', memberId: 'm1' };
    const after = { ...before, amount: '380000.00', channel: 'TRANSFER' };
    expect(describeChanges(before, after, names)).toEqual([
      { field: 'Monto', before: '$350.000', after: '$380.000' },
      { field: 'Medio', before: 'Efectivo', after: 'Transferencia' },
    ]);
  });

  it('names the account and the account of destination of an entry, and still reads the channel of an older log', () => {
    const accounts = { ...names, a1: 'Efectivo', a2: 'Nequi del pastor' };
    const before = { type: 'CHANNEL_TRANSFER', amount: '200000.00', fundId: 'f1', accountId: 'a1', toAccountId: 'a2' };
    expect(describeChanges(before, { ...before, accountId: 'a2', toAccountId: 'a1' }, accounts)).toEqual([
      { field: 'Cuenta', before: 'Efectivo', after: 'Nequi del pastor' },
      { field: 'Cuenta de destino', before: 'Nequi del pastor', after: 'Efectivo' },
    ]);
    expect(describeChanges({ channel: 'CASH' }, { channel: 'TRANSFER' }, accounts)).toEqual([
      { field: 'Medio', before: 'Efectivo', after: 'Transferencia' },
    ]);
  });

  it('shows how a new thing was left, with no "before"', () => {
    const after = { type: 'EXPENSE', date: '2026-12-12', concept: 'Pago aseo', amount: '120000.00', fundId: 'f1', channel: 'CASH', ministryId: 'mi1', relatedParty: false };
    expect(describeChanges(null, after, names)).toEqual([
      { field: 'Tipo', before: null, after: 'Gasto' },
      { field: 'Fecha', before: null, after: '12-dic-2026' },
      { field: 'Concepto', before: null, after: 'Pago aseo' },
      { field: 'Monto', before: null, after: '$120.000' },
      { field: 'Fondo', before: null, after: 'Ofrendas' },
      { field: 'Medio', before: null, after: 'Efectivo' },
      { field: 'Ministerio', before: null, after: 'Administración' },
      { field: 'Persona vinculada', before: null, after: 'No' },
    ]);
  });

  it('shows what a deleted thing was, with no "after", and skips empty values', () => {
    expect(describeChanges({ name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false, note: null }, null, names)).toEqual([
      { field: 'Nombre', before: 'Protemplo', after: null },
      { field: 'Tipo', before: 'Fondo', after: null },
      { field: 'Estado', before: 'Activo', after: null },
      { field: 'Restringido', before: 'No', after: null },
    ]);
  });

  it('lists the catalogs and the accounts a new church starts with', () => {
    const after = { name: 'Iglesia Prueba', funds: ['Diezmos', 'Ofrendas'], ministries: ['Administración'], accounts: ['Efectivo', 'Nequi del tesorero'] };
    expect(describeChanges(null, after, names, 'Church')).toEqual([
      { field: 'Nombre', before: null, after: 'Iglesia Prueba' },
      { field: 'Fondos', before: null, after: 'Diezmos, Ofrendas' },
      { field: 'Ministerios', before: null, after: 'Administración' },
      { field: 'Cuentas', before: null, after: 'Efectivo, Nequi del tesorero' },
    ]);
  });

  it('reads the kind of a ministry with its own words, never with those of a fund', () => {
    const kindOf = (kind: string) =>
      describeChanges(null, { name: 'Música', kind, active: true }, names, 'Ministry').filter((change) => change.field === 'Tipo');
    expect(kindOf('ADMINISTRATION')).toEqual([{ field: 'Tipo', before: null, after: 'Administración' }]);
    expect(kindOf('PRAISE')).toEqual([{ field: 'Tipo', before: null, after: 'Alabanzas' }]);
  });

  it('leaves out the kind of a regular ministry, which says nothing', () => {
    const snapshot = { name: 'Eventos', kind: 'REGULAR', active: true };
    expect(describeChanges(null, snapshot, names, 'Ministry')).toEqual([
      { field: 'Nombre', before: null, after: 'Eventos' },
      { field: 'Estado', before: null, after: 'Activo' },
    ]);
    expect(describeChanges(snapshot, null, names, 'Ministry')).toEqual([
      { field: 'Nombre', before: 'Eventos', after: null },
      { field: 'Estado', before: 'Activo', after: null },
    ]);
  });

  it('keeps the kind of a fund as it was', () => {
    expect(describeChanges(null, { kind: 'REGULAR' }, names, 'Fund')).toEqual([{ field: 'Tipo', before: null, after: 'Fondo' }]);
    expect(describeChanges(null, { kind: 'TITHES' }, names, 'Fund')).toEqual([{ field: 'Tipo', before: null, after: 'Fondo de diezmos' }]);
    expect(describeChanges(null, { kind: 'GENERAL' }, names, 'Fund')).toEqual([{ field: 'Tipo', before: null, after: 'Fondo General' }]);
  });

  it('says whether an income of the fund General is a tithe or an offering (issue 162)', () => {
    expect(describeChanges({ incomeClass: 'OFFERING' }, { incomeClass: 'TITHE' }, names)).toEqual([
      { field: 'Clase', before: 'Ofrenda', after: 'Diezmo' },
    ]);
  });

  it('writes states, roles and counts in words', () => {
    expect(describeChanges({ type: 'FAMILY', active: true }, { type: 'FAMILY', active: false }, names)).toEqual([
      { field: 'Estado', before: 'Activo', after: 'Desactivado' },
    ]);
    expect(describeChanges(null, { role: 'PASTOR' }, names)).toEqual([{ field: 'Rol', before: null, after: 'Pastor' }]);
    expect(describeChanges({ status: 'OPEN' }, { status: 'CLOSED', attendeeIds: ['u1', 'u2'], entryIds: ['e1'] }, names)).toEqual([
      { field: 'Estado', before: 'Abierta', after: 'Cerrada' },
      { field: 'Presentes', before: null, after: '2' },
      { field: 'Movimientos', before: null, after: '1' },
    ]);
  });

  it('says that a member became a company (issue 336)', () => {
    expect(describeChanges({ type: 'FAMILY', active: true }, { type: 'COMPANY', active: true }, names, 'Member')).toEqual([
      { field: 'Tipo', before: 'Familia', after: 'Empresa' },
    ]);
  });

  it('tells the title an opened reconciliation was saved with (issue 331)', () => {
    expect(describeChanges(null, { title: 'Quincena del 15-dic-2026', fortnight: '2026-12-15' }, names)).toEqual([
      { field: 'Título', before: null, after: 'Quincena del 15-dic-2026' },
      { field: 'Quincena', before: null, after: '15-dic-2026' },
    ]);
  });

  it('says so when an id no longer resolves, and has nothing to show for an empty change', () => {
    expect(describeChanges(null, { fundId: 'gone' }, names)).toEqual([{ field: 'Fondo', before: null, after: 'Ya no existe' }]);
    expect(describeChanges(null, null, names)).toEqual([]);
    expect(describeChanges({ amount: '1.00' }, { amount: '1.00' }, names)).toEqual([]);
  });
});

describe('summarizeChanges', () => {
  it('says which data changed, in singular and plural', () => {
    expect(summarizeChanges([{ field: 'Monto', before: '$1', after: '$2' }])).toBe('1 dato cambió: monto');
    expect(
      summarizeChanges([
        { field: 'Monto', before: '$1', after: '$2' },
        { field: 'Medio', before: 'Efectivo', after: 'Transferencia' },
      ]),
    ).toBe('2 datos cambiaron: monto, medio');
  });

  it('says what a new thing is, with its first two data', () => {
    expect(
      summarizeChanges([
        { field: 'Monto', before: null, after: '$486.000' },
        { field: 'Fondo', before: null, after: 'Ofrendas' },
        { field: 'Medio', before: null, after: 'Efectivo' },
      ]),
    ).toBe('Nuevo: $486.000 · Ofrendas');
  });

  it('says what a deleted thing was, and has a line for an entry with nothing to show', () => {
    expect(summarizeChanges([{ field: 'Nombre', before: 'Protemplo', after: null }])).toBe('Se borró: Protemplo');
    expect(summarizeChanges([])).toBe('Sin datos que mostrar');
  });
});

describe('the reconciliation worked without connection (issue 443)', () => {
  it('reads the attendees noted, the joining and the change stepped on, in the topic of the reconciliation', () => {
    expect(describeAction({ action: 'reconciliation.attendeesNoted' })).toMatchObject({ sentence: 'anotó los presentes', title: 'Presentes anotados', tone: 'edit' });
    expect(describeAction({ action: 'reconciliation.joined' })).toMatchObject({
      sentence: 'unió a la conciliación abierta lo anotado sin conexión',
      title: 'Conciliación unida',
    });
    expect(describeAction({ action: 'reconciliation.changeOverwritten' })).toMatchObject({
      sentence: 'pisó un cambio hecho desde otro dispositivo',
      title: 'Cambio pisado',
      tone: 'edit',
    });
  });

  it('shows the part, what was there before and what stayed, and when the other change was made', () => {
    expect(
      describeChanges(
        { part: 'COUNTED_CASH', value: '$2.150.000', changedAt: '2026-12-20T15:05:00.000Z' },
        { part: 'COUNTED_CASH', value: '$2.158.000' },
        {},
        'Reconciliation',
      ),
    ).toEqual([
      { field: 'Parte', before: 'Efectivo contado', after: 'Efectivo contado' },
      { field: 'Valor', before: '$2.150.000', after: '$2.158.000' },
      { field: 'Cambio del otro dispositivo', before: '20-dic-2026, 10:05 a. m.', after: null },
    ]);
    expect(describeChanges(null, { joinedId: '22222222-2222-4222-8222-222222222222' }, {})).toEqual([]);
  });
});

describe('the counted cash of a reconciliation', () => {
  it('reads as noting the counted cash, with pesos', () => {
    expect(describeAction({ action: 'reconciliation.countedCashNoted' })).toMatchObject({
      sentence: 'anotó el efectivo contado',
      title: 'Efectivo contado anotado',
    });
    expect(describeChanges({ countedCash: null }, { countedCash: '370000.00' }, {})).toEqual([
      { field: 'Efectivo contado', before: null, after: '$370.000' },
    ]);
  });
});

describe('the real money of a reconciliation', () => {
  it('reads as noting the real money, with pesos and the note, zero included', () => {
    expect(describeAction({ action: 'reconciliation.realMoneyNoted' })).toMatchObject({
      sentence: 'anotó la plata real',
      title: 'Plata real anotada',
    });
    expect(describeChanges({ realCash: '5000.00', cashNote: null }, { realCash: '0.00', cashNote: 'Se consignó todo' }, {})).toEqual([
      { field: 'Efectivo real', before: '$5.000', after: '$0' },
      { field: 'Nota del efectivo', before: null, after: 'Se consignó todo' },
    ]);
    expect(describeChanges(null, { realTransfer: '200000.00', transferNote: null }, {})).toEqual([
      { field: 'Plata real en transferencia', before: null, after: '$200.000' },
    ]);
  });
});

describe('the transfer to the Diezmo de diezmos', () => {
  it('reads as adjusting it, with the proposal and what was chosen in pesos', () => {
    expect(describeAction({ action: 'reconciliation.titheTransferAdjusted' })).toMatchObject({
      sentence: 'ajustó el traslado al Diezmo de diezmos',
      title: 'Traslado al Diezmo de diezmos ajustado',
    });
    expect(describeChanges({ titheTransfer: '12345.00' }, { titheTransfer: '0.00', titheProposal: '12345.00' }, {})).toEqual([
      { field: 'Traslado al Diezmo de diezmos', before: '$12.345', after: '$0' },
      { field: 'Propuesta del 10 %', before: null, after: '$12.345' },
    ]);
  });
});

describe('a reversal in the log', () => {
  const before = { type: 'EXPENSE', concept: 'Compra de sillas', amount: '640000.00', voided: false };
  const after = { ...before, voided: true, reversalReason: 'Se registró dos veces.', reversalId: 'e2' };

  it('says the entry went from live to reversed, and why, without showing ids', () => {
    expect(describeChanges(before, after, {})).toEqual([
      { field: 'Estado', before: 'Vigente', after: 'Anulado' },
      { field: 'Motivo', before: null, after: 'Se registró dos veces.' },
    ]);
  });

  it('sums it up with amount and reason', () => {
    expect(describeReversal(after)).toEqual([
      { field: 'Monto', before: null, after: '$640.000' },
      { field: 'Motivo', before: null, after: 'Se registró dos veces.' },
    ]);
  });

  it('names the deletion of a pending reversal, without the id of what it reversed', () => {
    const snapshot = { type: 'REVERSAL', concept: 'Anulación: Compra de sillas', reversesId: 'e1', reversalReason: 'Se registró dos veces.' };
    expect(describeAction({ action: 'entry.deleted', before: snapshot })).toMatchObject({
      sentence: 'borró una anulación',
      title: 'Anulación borrada',
    });
    expect(describeChanges(snapshot, null, {}).map((change) => [change.field, change.before])).toEqual([
      ['Tipo', 'Anulación'],
      ['Concepto', 'Anulación: Compra de sillas'],
      ['Motivo', 'Se registró dos veces.'],
    ]);
  });
});

describe('accepting the privacy notice', () => {
  it('reads as accepting it, with the version of the text', () => {
    expect(describeAction({ action: 'privacy.accepted' })).toMatchObject({
      sentence: 'aceptó el aviso de privacidad',
      badge: 'Aceptó el aviso de privacidad',
      title: 'Aviso de privacidad aceptado',
      tone: 'create',
      icon: 'check',
    });
    expect(describeChanges(null, { noticeVersion: '2026-12-provisional' }, {})).toEqual([
      { field: 'Versión del aviso', before: null, after: '2026-12-provisional' },
    ]);
  });
});

describe('accepting a legal text', () => {
  it('reads as accepting a legal text, with its type, version and declaration', () => {
    expect(describeAction({ action: 'legal.accepted' })).toMatchObject({
      sentence: 'aceptó un texto legal',
      title: 'Texto legal aceptado',
      tone: 'create',
      icon: 'check',
    });
    expect(describeChanges(null, { textType: 'TERMS', textVersion: '1', representsChurch: true }, {})).toEqual([
      { field: 'Texto', before: null, after: 'Términos de servicio y contrato de transmisión' },
      { field: 'Versión del texto', before: null, after: '1' },
      { field: 'Declaró que actúa en nombre de la iglesia', before: null, after: 'Sí' },
    ]);
  });
});

describe('openingSnapshot: the opening balances are told by their date, not by a fortnight (issue #76)', () => {
  const opened = { opening: true, fortnight: '2026-11-30', meetingDate: '2026-12-07' };

  it('shows «Fecha de los saldos» where the fortnight was', () => {
    expect(describeChanges(null, openingSnapshot(opened, '2026-10-05'), {})).toEqual([
      { field: 'Saldos iniciales', before: null, after: 'Sí' },
      { field: 'Fecha de los saldos', before: null, after: '5-oct-2026' },
      { field: 'Reunión', before: null, after: '7-dic-2026' },
    ]);
  });

  it('shows neither while no balance is loaded', () => {
    expect(describeChanges(null, openingSnapshot(opened, null), {}).map((change) => change.field)).toEqual([
      'Saldos iniciales',
      'Reunión',
    ]);
  });

  it('keeps the date the log saved at the closing', () => {
    const closed = { status: 'CLOSED', fortnight: '2026-09-30', balancesDate: '2026-10-05' };

    expect(openingSnapshot(closed, '2026-10-20')).toEqual({ status: 'CLOSED', balancesDate: '2026-10-05' });
  });

  it('adds nothing to what says no fortnight, nor to a missing snapshot', () => {
    expect(openingSnapshot({ realCash: '10.00' }, '2026-10-05')).toEqual({ realCash: '10.00' });
    expect(openingSnapshot(null, '2026-10-05')).toBeNull();
  });
});

describe('a change of password (ALF-96)', () => {
  it('reads as in the Design, without any datum of the password', () => {
    expect(describeAction({ action: 'user.passwordChanged' })).toMatchObject({
      sentence: 'cambió su clave',
      badge: 'Cambió su clave',
      title: 'Clave cambiada',
      tone: 'edit',
    });
    expect(summarizeChanges([], 'user.passwordChanged')).toBe('Sin datos de la clave');
  });

  it('says when it was done with the link of the mail, also without any datum of the password', () => {
    expect(describeAction({ action: 'user.passwordReset' })).toMatchObject({
      sentence: 'cambió su clave con el enlace del correo',
      badge: 'Cambió su clave con el enlace del correo',
      title: 'Clave cambiada',
      tone: 'edit',
    });
    expect(summarizeChanges([], 'user.passwordReset')).toBe('Sin datos de la clave');
  });
});

describe('a change of name (ALF-95)', () => {
  const [before, after] = [{ name: 'Lucía Vargas' }, { name: 'Lucía Vargas Ríos' }];

  it('reads as in the Design, with the name before and after', () => {
    expect(describeAction({ action: 'user.nameChanged', before, after })).toMatchObject({
      sentence: 'cambió su nombre',
      badge: 'Cambió su nombre',
      title: 'Nombre cambiado',
      tone: 'edit',
      icon: 'edit',
    });
    const changes = describeChanges(before, after, {}, 'User');
    expect(changes).toEqual([{ field: 'Nombre', before: 'Lucía Vargas', after: 'Lucía Vargas Ríos' }]);
    expect(summarizeChanges(changes, 'user.nameChanged')).toBe('Antes: Lucía Vargas · Después: Lucía Vargas Ríos');
  });
});

describe('the anonymous tithe in the log', () => {
  it('says that the mark was taken away when a member is assigned', () => {
    expect(describeChanges({ anonymous: true, memberId: null }, { anonymous: false, memberId: 'm-1' }, { 'm-1': 'Ana Prueba' })).toEqual([
      { field: 'Diezmo anónimo', before: 'Sí', after: 'No' },
      { field: 'Miembro', before: null, after: 'Ana Prueba' },
    ]);
  });
});

describe('the real money of an account in the audit log (spec 155)', () => {
  const names = { 'a-np': 'Nequi del pastor' };

  it('says which account it is, even though only the money changed', () => {
    const before = { accountId: 'a-np', realMoney: '480000.00', realMoneyNote: null };
    const after = { accountId: 'a-np', realMoney: '500000.00', realMoneyNote: 'Apareció el billete' };

    expect(describeChanges(before, after, names)).toEqual([
      { field: 'Cuenta', before: 'Nequi del pastor', after: 'Nequi del pastor' },
      { field: 'Plata real', before: '$480.000', after: '$500.000' },
      { field: 'Nota de la diferencia', before: null, after: 'Apareció el billete' },
    ]);
  });

  it('still reads the ones written by channel', () => {
    expect(describeChanges({ realCash: null }, { realCash: '480000.00' }, {})).toEqual([
      { field: 'Efectivo real', before: null, after: '$480.000' },
    ]);
  });
});

describe('the catalog of accounts in the audit log (issue 160)', () => {
  it.each([
    ['moneyAccount.created', 'creó una cuenta', 'Cuenta creada', 'create'],
    ['moneyAccount.renamed', 'renombró una cuenta', 'Cuenta renombrada', 'edit'],
    ['moneyAccount.deactivated', 'desactivó una cuenta', 'Cuenta desactivada', 'edit'],
    ['moneyAccount.activated', 'reactivó una cuenta', 'Cuenta reactivada', 'edit'],
  ])('reads %s as «%s»', (action, sentence, title, tone) => {
    expect(describeAction({ action })).toMatchObject({ sentence, title, tone });
  });

  it('says whether an account is active, in feminine', () => {
    expect(describeChanges({ name: 'Nequi del pastor', active: false }, { name: 'Nequi del pastor', active: true }, {}, 'MoneyAccount')).toEqual([
      { field: 'Estado', before: 'Desactivada', after: 'Activa' },
    ]);
  });
});

describe('the line items in the log (issue 163)', () => {
  const names = { admin: 'Administración', temple: 'Protemplo' };

  it('says what a payment is, with its ministry', () => {
    expect(
      describeChanges(null, { name: 'Aseo', kind: 'REGULAR', type: 'PAYMENT', ministryId: 'admin', toFundId: null, active: true }, names, 'LineItem'),
    ).toEqual([
      { field: 'Nombre', before: null, after: 'Aseo' },
      { field: 'Tipo', before: null, after: 'Pago' },
      { field: 'Ministerio', before: null, after: 'Administración' },
      { field: 'Estado', before: null, after: 'Activo' },
    ]);
  });

  it('says when it becomes a transfer to a fund', () => {
    expect(
      describeChanges(
        { name: 'Aseo', type: 'PAYMENT', ministryId: 'admin', toFundId: null },
        { name: 'Aseo', type: 'TRANSFER', ministryId: null, toFundId: 'temple' },
        names,
        'LineItem',
      ),
    ).toEqual([
      { field: 'Tipo', before: 'Pago', after: 'Traslado a un fondo' },
      { field: 'Ministerio', before: 'Administración', after: null },
      { field: 'Fondo de destino', before: null, after: 'Protemplo' },
    ]);
  });

  it('lists them among what a new church starts with', () => {
    expect(describeChanges(null, { lineItems: ['Nómina', 'Otros gastos'] }, names, 'Church')).toEqual([
      { field: 'Rubros', before: null, after: 'Nómina, Otros gastos' },
    ]);
  });
});

describe('a change of the title of a reconciliation (issue 332)', () => {
  it('says so, with the title before and after', () => {
    const before = { title: 'Quincena del 15-dic-2026' };
    const after = { title: 'Reunión inventada' };

    expect(describeAction({ action: 'reconciliation.titleChanged', before, after })).toEqual({
      sentence: 'cambió el título de una conciliación',
      badge: 'Cambió el título de una conciliación',
      title: 'Título cambiado',
      tone: 'edit',
      icon: 'edit',
    });
    expect(describeChanges(before, after, {})).toEqual([{ field: 'Título', before: 'Quincena del 15-dic-2026', after: 'Reunión inventada' }]);
  });
});

describe('a flag change in the log of a church', () => {
  it('reads as turning a function on or off', () => {
    expect(describeAction({ action: 'flag.enabled' })).toMatchObject({
      sentence: 'encendió una función',
      badge: 'Encendió una función',
      title: 'Función encendida',
      tone: 'edit',
    });
    expect(describeAction({ action: 'flag.disabled' })).toMatchObject({
      sentence: 'apagó una función',
      title: 'Función apagada',
      tone: 'edit',
    });
  });

  it('shows the function, its state and the operator in Spanish', () => {
    expect(describeChanges({ enabled: false }, { flag: 'some-flag', enabled: true, operator: 'ops' }, {}, 'ChurchFeatureFlag')).toEqual([
      { field: 'Encendida', before: 'No', after: 'Sí' },
      { field: 'Función', before: null, after: 'some-flag' },
      { field: 'Operador', before: null, after: 'ops' },
    ]);
  });

  it('describes the download of the copy in Excel (issue 379)', () => {
    expect(describeAction({ action: 'church.exported' })).toMatchObject({
      sentence: 'descargó la copia en Excel',
      badge: 'Descargó la copia en Excel',
      title: 'Copia en Excel descargada',
      tone: 'other',
      icon: 'check',
    });
  });

  it('describes the download of a filtered table, with its table and filters in words (issue 398)', () => {
    expect(describeAction({ action: 'church.tableDownloaded', after: { table: 'LEDGER' } })).toMatchObject({
      sentence: 'descargó el Libro en Excel',
      badge: 'Descargó el Libro en Excel',
      title: 'Tabla descargada en Excel',
      tone: 'other',
      icon: 'check',
    });
    expect(describeAction({ action: 'church.tableDownloaded' }).sentence).toBe('descargó una tabla en Excel');
    expect(
      describeChanges(
        null,
        {
          table: 'LEDGER',
          kinds: ['TITHE', 'EXPENSE'],
          accountId: 'c1',
          ministryId: 'm1',
          memberId: 'p1',
          entryStatus: 'PENDING',
          from: '2026-11-01',
          to: '2026-11-30',
        },
        { c1: 'Nequi', m1: 'Jóvenes', p1: 'Familia Inventada' },
        'Church',
      ),
    ).toEqual([
      { field: 'Tabla', before: null, after: 'Libro' },
      { field: 'Tipo', before: null, after: 'Diezmo, Gasto' },
      { field: 'Cuenta', before: null, after: 'Nequi' },
      { field: 'Ministerio', before: null, after: 'Jóvenes' },
      { field: 'Miembro', before: null, after: 'Familia Inventada' },
      { field: 'Estado', before: null, after: 'Pendientes' },
      { field: 'Desde', before: null, after: '1-nov-2026' },
      { field: 'Hasta', before: null, after: '30-nov-2026' },
    ]);
  });

  it('describes the download of the ledger of a fund, with its fund and side in words (issue 400)', () => {
    expect(describeAction({ action: 'church.tableDownloaded', after: { table: 'FUND_LEDGER' } })).toMatchObject({
      sentence: 'descargó el Libro del fondo en Excel',
      badge: 'Descargó el Libro del fondo en Excel',
      title: 'Tabla descargada en Excel',
    });
    expect(
      describeChanges(
        null,
        { table: 'FUND_LEDGER', fundId: 'f1', sides: ['IN', 'OUT'], from: '2026-11-01', to: '2026-11-30' },
        { f1: 'Protemplo' },
        'Church',
      ),
    ).toEqual([
      { field: 'Tabla', before: null, after: 'Libro del fondo' },
      { field: 'Fondo', before: null, after: 'Protemplo' },
      { field: 'Sentido', before: null, after: 'Entra, Sale' },
      { field: 'Desde', before: null, after: '1-nov-2026' },
      { field: 'Hasta', before: null, after: '30-nov-2026' },
    ]);
  });

  it('describes the download of the list of members, with its search and status in words (issue 401)', () => {
    expect(describeAction({ action: 'church.tableDownloaded', after: { table: 'MEMBERS' } })).toMatchObject({
      sentence: 'descargó la lista de Miembros en Excel',
      badge: 'Descargó la lista de Miembros en Excel',
      title: 'Tabla descargada en Excel',
    });
    expect(describeChanges(null, { table: 'MEMBERS', search: 'ana', status: 'ACTIVE' }, {}, 'Church')).toEqual([
      { field: 'Tabla', before: null, after: 'Miembros' },
      { field: 'Búsqueda', before: null, after: 'ana' },
      { field: 'Estado', before: null, after: 'Activos' },
    ]);
    expect(describeChanges(null, { table: 'MEMBERS', status: 'INACTIVE' }, {}, 'Church')[1]).toEqual({ field: 'Estado', before: null, after: 'Desactivados' });
  });

  it('describes the withdrawal and the reactivation of a church (issue 380)', () => {
    expect(describeAction({ action: 'church.withdrawn' })).toMatchObject({
      sentence: 'retiró la iglesia de Alfolí',
      badge: 'Retiró la iglesia de Alfolí',
      title: 'Iglesia retirada',
      tone: 'edit',
    });
    expect(describeAction({ action: 'church.reactivated' })).toMatchObject({
      sentence: 'reactivó la iglesia',
      title: 'Iglesia reactivada',
      tone: 'edit',
    });
  });

  it('describes a change of the details of the church (issue 373)', () => {
    expect(describeAction({ action: 'church.detailsChanged' })).toMatchObject({
      sentence: 'cambió los datos de la iglesia',
      title: 'Datos de la iglesia cambiados',
      tone: 'edit',
    });
    expect(
      describeChanges(
        { city: 'Pereira', nit: null, contact: null },
        { city: 'Cali', nit: '900.123.456-7', contact: 'tesoreria@ejemplo.test' },
        {},
        'Church',
      ),
    ).toEqual([
      { field: 'Ciudad', before: 'Pereira', after: 'Cali' },
      { field: 'NIT', before: null, after: '900.123.456-7' },
      { field: 'Contacto para consultas', before: null, after: 'tesoreria@ejemplo.test' },
    ]);
    expect(describeChanges({ address: 'a', phone: 'b', email: 'c', representative: 'd' }, {}, {}, 'Church')).toEqual([
      { field: 'Dirección', before: 'a', after: null },
      { field: 'Teléfono', before: 'b', after: null },
      { field: 'Correo', before: 'c', after: null },
      { field: 'Representante legal o pastor responsable', before: 'd', after: null },
    ]);
  });
});

describe('the reclamo en trámite mark in the audit log', () => {
  it('reads the date the mark starts from, and the date it was cleared from', () => {
    expect(describeChanges({ claimSince: null }, { claimSince: '2026-12-12' }, {}, 'Member')).toEqual([
      { field: 'Reclamo en trámite desde', before: null, after: '12-dic-2026' },
    ]);
    expect(describeChanges({ claimSince: '2026-12-12' }, { claimSince: null }, {}, 'Member')).toEqual([
      { field: 'Reclamo en trámite desde', before: '12-dic-2026', after: null },
    ]);
  });
});

describe('downloading the legend of the envelope', () => {
  it('reads as downloading the legend, with its kind and how', () => {
    expect(describeAction({ action: 'church.legendDownloaded' })).toMatchObject({
      sentence: 'descargó la leyenda del sobre',
      title: 'Leyenda del sobre descargada',
      tone: 'other',
      icon: 'check',
    });
    expect(describeChanges(null, { legend: 'STAMP', legendFormat: 'PRINT' }, {})).toEqual([
      { field: 'Leyenda', before: null, after: 'Sello' },
      { field: 'Cómo', before: null, after: 'Impresa' },
    ]);
    expect(describeChanges(null, { legend: 'ENVELOPE', legendFormat: 'TEXT' }, {})).toEqual([
      { field: 'Leyenda', before: null, after: 'Sobre' },
      { field: 'Cómo', before: null, after: 'Texto descargado' },
    ]);
  });
});

describe('closing the first steps', () => {
  it('reads as closing the guide', () => {
    expect(describeAction({ action: 'church.firstStepsClosed' })).toMatchObject({
      sentence: 'cerró la guía de primeros pasos',
      title: 'Guía de primeros pasos cerrada',
      tone: 'other',
      icon: 'check',
    });
  });
});

describe('what was recorded without connection, in the log (issue 437)', () => {
  it('says when it was recorded on the device and when it was sent', () => {
    expect(offlineNote(new Date('2026-12-20T14:40:00Z'), new Date('2026-12-20T17:15:00Z'))).toBe(
      'Registrado sin conexión a las 9:40 a. m., enviado a las 12:15 p. m.',
    );
  });

  it('names the day it was recorded when it was sent on another day', () => {
    expect(offlineNote(new Date('2026-12-20T23:50:00Z'), new Date('2026-12-21T13:05:00Z'))).toBe(
      'Registrado sin conexión el 20-dic-2026 a las 6:50 p. m., enviado a las 8:05 a. m.',
    );
  });

  it('has nothing to say of what was recorded with connection', () => {
    expect(offlineNote(null, new Date('2026-12-21T13:05:00Z'))).toBeNull();
  });
});
