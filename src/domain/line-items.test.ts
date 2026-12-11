import { describe, expect, it } from 'vitest';
import type { CatalogItem } from './catalog';
import type { Fund } from './funds';
import {
  byCatalogOrder,
  destinationFunds,
  planFundLineItem,
  planLineItemEdit,
  planNewLineItem,
  type LineItem,
  type LineItemTargets,
} from './line-items';

const fund = (id: string, name: string, kind: Fund['kind'] = 'REGULAR', active = true): Fund => ({
  id,
  name,
  kind,
  active,
  restricted: false,
});

const general = fund('f-general', 'General', 'GENERAL');
const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES');
const temple = fund('f-temple', 'Protemplo');
const closed = fund('f-closed', 'Viejo', 'REGULAR', false);

const ministry = (id: string, name: string, kind: 'REGULAR' | 'ADMINISTRATION' = 'REGULAR', active = true): CatalogItem => ({
  id,
  name,
  kind,
  active,
  protected: kind === 'ADMINISTRATION',
});

const administration = ministry('m-admin', 'Administración', 'ADMINISTRATION');
const ladies = ministry('m-ladies', 'Damas');
const gone = ministry('m-gone', 'Eventos', 'REGULAR', false);

const targets: LineItemTargets = {
  funds: [general, titheOfTithes, temple, closed],
  ministries: [administration, ladies, gone],
};

const lineItem = (overrides: Partial<LineItem> & { id: string; name: string }): LineItem => {
  const kind = overrides.kind ?? 'REGULAR';
  return {
    active: true,
    kind,
    protected: kind !== 'REGULAR',
    type: 'PAYMENT',
    ministryId: administration.id,
    toFundId: null,
    ...overrides,
  };
};

const rent = lineItem({ id: 'r-rent', name: 'Arriendo' });
const building = lineItem({ id: 'r-temple', name: 'Construcción', type: 'TRANSFER', ministryId: null, toFundId: temple.id });
const tithe = lineItem({
  id: 'r-dd',
  name: 'Diezmo de diezmos',
  kind: 'TITHE_OF_TITHES',
  type: 'TRANSFER',
  ministryId: null,
  toFundId: titheOfTithes.id,
});
const payroll = lineItem({ id: 'r-payroll', name: 'Nómina', kind: 'PAYROLL' });
const others = lineItem({ id: 'r-others', name: 'Otros gastos', kind: 'OTHER_EXPENSES' });
const items = [rent, building, tithe, payroll, others];

const refused = (...errors: string[]) => ({ ok: false, errors });

describe('a new line item', () => {
  it('is a payment with its default ministry', () => {
    expect(planNewLineItem(items, { name: '  Aseo ', type: 'PAYMENT', ministryId: ladies.id }, targets)).toEqual({
      ok: true,
      item: { name: 'Aseo', active: true, kind: 'REGULAR', type: 'PAYMENT', ministryId: ladies.id, toFundId: null },
    });
  });

  it('is a payment of Administración when nothing else is said', () => {
    expect(planNewLineItem(items, { name: 'Aseo' }, targets)).toMatchObject({
      item: { type: 'PAYMENT', ministryId: administration.id, toFundId: null },
    });
  });

  it('is a transfer to a fund, with no ministry', () => {
    expect(planNewLineItem(items, { name: 'Mantenimiento', type: 'TRANSFER', toFundId: temple.id, ministryId: ladies.id }, targets)).toEqual({
      ok: true,
      item: { name: 'Mantenimiento', active: true, kind: 'REGULAR', type: 'TRANSFER', ministryId: null, toFundId: temple.id },
    });
  });

  it('needs a name, and one no other line item has', () => {
    expect(planNewLineItem(items, { name: '  ' }, targets)).toEqual(refused('Escriba el nombre del rubro.'));
    expect(planNewLineItem(items, { name: 'arriendo' }, targets)).toEqual(refused('Ya existe un rubro con el nombre «Arriendo».'));
  });

  it('does not take a transfer to the fund General', () => {
    expect(planNewLineItem(items, { name: 'Aseo', type: 'TRANSFER', toFundId: general.id }, targets)).toEqual(
      refused('El fondo General no puede ser el destino: de él sale la plata.'),
    );
  });

  it('does not take a transfer to a deactivated fund', () => {
    expect(planNewLineItem(items, { name: 'Aseo', type: 'TRANSFER', toFundId: closed.id }, targets)).toEqual(
      refused('El fondo «Viejo» está desactivado: elija otro.'),
    );
  });

  it('asks for the destination of a transfer, which has to be a fund of the church', () => {
    expect(planNewLineItem(items, { name: 'Aseo', type: 'TRANSFER' }, targets)).toEqual(refused('Elija el fondo de destino.'));
    expect(planNewLineItem(items, { name: 'Aseo', type: 'TRANSFER', toFundId: 'otro' }, targets)).toEqual(refused('El fondo no existe.'));
  });

  it('takes an active ministry of the church for a payment', () => {
    expect(planNewLineItem(items, { name: 'Aseo', ministryId: '' }, targets)).toEqual(refused('Elija el ministerio por defecto.'));
    expect(planNewLineItem(items, { name: 'Aseo', ministryId: 'otro' }, targets)).toEqual(refused('El ministerio no existe.'));
    expect(planNewLineItem(items, { name: 'Aseo', ministryId: gone.id }, targets)).toEqual(
      refused('El ministerio «Eventos» está desactivado: elija otro.'),
    );
  });
});

describe('editing a line item', () => {
  it('turns a payment into a transfer, and back', () => {
    expect(planLineItemEdit(items, rent.id, { name: 'Arriendo', type: 'TRANSFER', toFundId: temple.id }, targets)).toEqual({
      ok: true,
      before: rent,
      after: { ...rent, type: 'TRANSFER', ministryId: null, toFundId: temple.id },
    });
    expect(planLineItemEdit(items, building.id, { name: 'Construcción', type: 'PAYMENT' }, targets)).toMatchObject({
      after: { type: 'PAYMENT', ministryId: administration.id, toFundId: null },
    });
  });

  it('keeps what is not said: only the name changes', () => {
    expect(planLineItemEdit(items, building.id, { name: ' Obra  nueva ' }, targets)).toEqual({
      ok: true,
      before: building,
      after: { ...building, name: 'Obra nueva' },
    });
  });

  it('applies the rules of the destination to a new one', () => {
    expect(planLineItemEdit(items, building.id, { name: 'Construcción', toFundId: general.id }, targets)).toEqual(
      refused('El fondo General no puede ser el destino: de él sale la plata.'),
    );
    expect(planLineItemEdit(items, building.id, { name: 'Construcción', toFundId: closed.id }, targets)).toEqual(
      refused('El fondo «Viejo» está desactivado: elija otro.'),
    );
  });

  it('can be renamed though its fund or its ministry was deactivated since', () => {
    const toClosed = lineItem({ id: 'r-closed', name: 'Antiguo', type: 'TRANSFER', ministryId: null, toFundId: closed.id });
    const ofGone = lineItem({ id: 'r-gone', name: 'Retiro', ministryId: gone.id });

    expect(planLineItemEdit([toClosed], toClosed.id, { name: 'Anterior', toFundId: closed.id }, targets)).toMatchObject({ ok: true });
    expect(planLineItemEdit([ofGone], ofGone.id, { name: 'Retiro anual', ministryId: gone.id }, targets)).toMatchObject({ ok: true });
  });

  it('refuses one that is not of the church', () => {
    expect(planLineItemEdit(items, 'otro', { name: 'X' }, targets)).toEqual(refused('El rubro no existe.'));
  });
});

describe('a line item with movements', () => {
  const used = { ...targets, entryCount: 1 };

  it('keeps its type', () => {
    expect(planLineItemEdit(items, rent.id, { name: 'Arriendo', type: 'TRANSFER', toFundId: temple.id }, used)).toEqual(
      refused('El rubro «Arriendo» ya tiene movimientos: su tipo no cambia.'),
    );
    expect(planLineItemEdit(items, building.id, { name: 'Construcción', type: 'PAYMENT' }, used)).toEqual(
      refused('El rubro «Construcción» ya tiene movimientos: su tipo no cambia.'),
    );
  });

  it('can still change its name and its ministry', () => {
    expect(planLineItemEdit(items, rent.id, { name: 'Alquiler', type: 'PAYMENT', ministryId: ladies.id }, used)).toMatchObject({
      after: { name: 'Alquiler', type: 'PAYMENT', ministryId: ladies.id },
    });
  });
});

describe('the fixed line items', () => {
  it('can be renamed', () => {
    for (const item of [tithe, payroll, others]) {
      expect(planLineItemEdit(items, item.id, { name: `${item.name} nuevo` }, targets)).toMatchObject({
        after: { name: `${item.name} nuevo`, kind: item.kind },
      });
    }
  });

  it('keep their type', () => {
    expect(planLineItemEdit(items, payroll.id, { name: 'Nómina', type: 'TRANSFER', toFundId: temple.id }, targets)).toEqual(
      refused('Es un rubro fijo: su tipo no cambia.'),
    );
    expect(planLineItemEdit(items, tithe.id, { name: 'Diezmo de diezmos', type: 'PAYMENT' }, targets)).toEqual(
      refused('Es un rubro fijo: su tipo no cambia.'),
    );
  });

  it('the Diezmo de diezmos always goes to its fund', () => {
    expect(planLineItemEdit(items, tithe.id, { name: 'Diezmo de diezmos', toFundId: temple.id }, targets)).toEqual(
      refused('El rubro «Diezmo de diezmos» siempre traslada al fondo Diezmo de diezmos.'),
    );
  });

  it('the payroll and the other expenses can change their ministry', () => {
    expect(planLineItemEdit(items, others.id, { name: 'Otros gastos', ministryId: ladies.id }, targets)).toMatchObject({
      after: { ministryId: ladies.id },
    });
  });
});

describe('the funds a transfer can go to', () => {
  it('are the active ones other than the General', () => {
    expect(destinationFunds(targets.funds)).toEqual([titheOfTithes, temple]);
  });
});

describe('the order of the catalog', () => {
  it('is the Diezmo de diezmos, the payroll, the rest by name, the other expenses and then the deactivated', () => {
    const off = lineItem({ id: 'r-off', name: 'Alquiler', active: false });
    expect([off, others, building, rent, payroll, tithe].sort(byCatalogOrder).map((item) => item.name)).toEqual([
      'Diezmo de diezmos',
      'Nómina',
      'Arriendo',
      'Construcción',
      'Otros gastos',
      'Alquiler',
    ]);
  });
});

describe('the transfer line item a new fund is born with (issue 172)', () => {
  const newFund = { id: 'f-new', name: 'Misiones' };
  const named = (...names: string[]) => names.map((name) => ({ name }));

  it('transfers to the fund and takes its name', () => {
    expect(planFundLineItem(named('Arriendo'), newFund)).toEqual({
      name: 'Misiones',
      kind: 'REGULAR',
      type: 'TRANSFER',
      toFundId: 'f-new',
      ministryId: null,
      active: true,
    });
  });

  it('says it is the transfer when another line item already has the name, whatever its capitals or accents', () => {
    expect(planFundLineItem(named('MISIÓNES'), newFund).name).toBe('Misiones (traslado)');
    expect(planFundLineItem(named('Misiones', 'Misiones (traslado)'), newFund).name).toBe('Misiones (traslado 2)');
  });

  it('never passes the length of a name', () => {
    const long = 'x'.repeat(60);

    expect(planFundLineItem(named(long), { id: 'f-new', name: long }).name).toBe(`${'x'.repeat(49)} (traslado)`);
  });
});
