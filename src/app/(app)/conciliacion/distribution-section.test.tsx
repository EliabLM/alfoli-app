import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenDistribution } from '@/server/treasury';
import { saveDistributionAction } from './actions';
import { DistributionSection } from './distribution-section';

// The section saves through a server action, which a component test cannot load.
vi.mock('./actions', () => ({ saveDistributionAction: vi.fn() }));

const save = vi.mocked(saveDistributionAction);

beforeEach(() => {
  save.mockReset();
  save.mockResolvedValue({ error: null, done: 1 });
});
afterEach(cleanup);

// The invented figures of the Design of spec 156.
const PESO = 100n;
const pesos = (amount: number) => BigInt(amount) * PESO;

const administration = { id: 'm-admin', name: 'Administración', kind: 'ADMINISTRATION' as const, active: true, protected: true };
const praise = { id: 'm-praise', name: 'Alabanza', kind: 'REGULAR' as const, active: true, protected: false };

const item = (id: string, name: string, extra: Partial<OpenDistribution['lineItems'][number]> = {}) => ({
  id,
  name,
  active: true,
  kind: 'REGULAR' as const,
  protected: false,
  type: 'PAYMENT' as const,
  ministryId: administration.id,
  toFundId: null,
  toFundName: null,
  ...extra,
});

const tithe = item('r-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES', protected: true, type: 'TRANSFER', ministryId: null, toFundId: 'f-dd', toFundName: 'Diezmo de diezmos' });
const payroll = item('r-payroll', 'Nómina', { kind: 'PAYROLL', protected: true });
const rent = item('r-rent', 'Arriendo');
const services = item('r-services', 'Servicios públicos');
const cabinet = item('r-children', 'Gabinete infantil', { type: 'TRANSFER', ministryId: null, toFundId: 'f-children', toFundName: 'Gabinete infantil' });
const others = item('r-others', 'Otros gastos', { kind: 'OTHER_EXPENSES', protected: true });

const accounts = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true },
];

const line = (id: string, lineItemId: string, accountId: string, amount: number, extra: object = {}) => ({
  id,
  lineItemId,
  concept: '',
  ministryId: null,
  parts: [{ accountId, amount: pesos(amount) }],
  ...extra,
});

const LINES = [
  line('0b6f6d3e-2a43-4d55-9f43-000000000001', tithe.id, 'a-ef', 144_000),
  line('0b6f6d3e-2a43-4d55-9f43-000000000002', payroll.id, 'a-nt', 400_000, { concept: 'Tesorera Lucía Vargas', ministryId: administration.id }),
  line('0b6f6d3e-2a43-4d55-9f43-000000000003', rent.id, 'a-np', 1_200_000, { concept: 'Arriendo del templo', ministryId: administration.id }),
  line('0b6f6d3e-2a43-4d55-9f43-000000000004', cabinet.id, 'a-ef', 0),
];

const distribution = (extra: Partial<OpenDistribution> = {}): OpenDistribution => ({
  saved: false,
  fromPrevious: true,
  lines: LINES,
  available: [
    { accountId: 'a-ef', name: 'Efectivo', available: pesos(3_250_000) },
    { accountId: 'a-nt', name: 'Nequi del tesorero', available: pesos(2_637_500) },
    { accountId: 'a-np', name: 'Nequi del pastor', available: pesos(1_400_000) },
  ],
  lineItems: [tithe, payroll, rent, services, cabinet, others],
  ministries: [administration, praise],
  accounts,
  ...extra,
});

const show = (props: { canWrite?: boolean; distribution?: OpenDistribution; status?: 'ready' | 'failed'; saveDelay?: number } = {}) =>
  render(
    <DistributionSection
      reconciliationId="r1"
      distribution={props.distribution ?? distribution()}
      canWrite={props.canWrite ?? true}
      reloading={{ status: props.status ?? 'ready', retry: () => {} }}
      saveDelay={props.saveDelay ?? 0}
    />,
  );

const strip = () => within(screen.getByRole('region', { name: 'Lo que queda' }));
const totals = () => within(screen.getByRole('region', { name: 'Totales' }));
const lineOf = (name: string) => within(screen.getByRole('group', { name }));
const lastSaved = () => save.mock.calls.at(-1)![0];

describe('the step Reparto of the reconciliation (issue 164)', () => {
  it('shows what is left of the fund General, in all and by account, and each line with its line item and account', () => {
    show();

    expect(screen.getByRole('heading', { name: 'Reparto' })).toBeTruthy();
    expect(screen.getByText('Sale lleno con el último reparto cerrado. Cambie lo que sea distinto esta quincena; se guarda solo.')).toBeTruthy();
    expect(strip().getByTestId('left').textContent).toBe('$5.543.500');
    expect(strip().getByText('de $7.287.500')).toBeTruthy();
    expect(strip().getByTestId('left-a-np').textContent).toBe('$200.000');
    expect(totals().getByTestId('distributed').textContent).toBe('$1.744.000');
    expect(totals().getByText('Repartido $1.200.000 de $1.400.000')).toBeTruthy();

    expect(lineOf('Diezmo de diezmos').getByText('Traslado a Diezmo de diezmos')).toBeTruthy();
    expect(lineOf('Diezmo de diezmos').queryByRole('textbox', { name: /Concepto/ })).toBeNull();
    expect(lineOf('Nómina · Tesorera Lucía Vargas').getByText('Pago')).toBeTruthy();
    expect(lineOf('Arriendo · Arriendo del templo').getByRole<HTMLSelectElement>('combobox', { name: 'Cuenta de Arriendo del templo' }).value).toBe('a-np');
    expect(lineOf('Gabinete infantil').getByText('En cero: no se registra ni sale en el acta, pero sigue en la plantilla.')).toBeTruthy();
    // What closing does with it (issue 165).
    expect(screen.getByText('Al cerrar, cada línea con monto pasa al libro con la fecha de la reunión. Lo que queda sigue en el fondo General.')).toBeTruthy();
  });

  it('lowers what is left as the treasurer types an amount or changes the account, and saves it by itself', async () => {
    show();

    fireEvent.change(screen.getByRole('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' }), { target: { value: '1300000' } });
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' }).value).toBe('1.300.000');
    expect(strip().getByTestId('left').textContent).toBe('$5.443.500');
    expect(strip().getByTestId('left-a-np').textContent).toBe('$100.000');

    fireEvent.change(screen.getByRole('combobox', { name: 'Cuenta de Arriendo del templo' }), { target: { value: 'a-nt' } });
    expect(strip().getByTestId('left-a-np').textContent).toBe('$1.400.000');
    expect(strip().getByTestId('left-a-nt').textContent).toBe('$937.500');

    await waitFor(() => expect(screen.getByText('Guardado · la conciliación sigue abierta')).toBeTruthy());
    expect(lastSaved()).toEqual({
      reconciliationId: 'r1',
      lines: [
        { id: LINES[0].id, lineItemId: tithe.id, concept: '', ministryId: null, parts: [{ accountId: 'a-ef', amount: '144.000' }] },
        { id: LINES[1].id, lineItemId: payroll.id, concept: 'Tesorera Lucía Vargas', ministryId: administration.id, parts: [{ accountId: 'a-nt', amount: '400.000' }] },
        { id: LINES[2].id, lineItemId: rent.id, concept: 'Arriendo del templo', ministryId: administration.id, parts: [{ accountId: 'a-nt', amount: '1.300.000' }] },
        { id: LINES[3].id, lineItemId: cabinet.id, concept: '', ministryId: null, parts: [{ accountId: 'a-ef', amount: '' }] },
      ],
    });
  });

  it('adds a line of an active line item and removes one, saying so', async () => {
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(screen.getByText('Elija el rubro de la línea nueva.')).toBeTruthy();

    const add = screen.getByRole('combobox', { name: 'Agregar línea' });
    expect(within(add).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Elija un rubro',
      'Diezmo de diezmos · traslado',
      'Nómina',
      'Arriendo',
      'Servicios públicos',
      'Gabinete infantil · traslado',
      'Otros gastos',
    ]);
    fireEvent.change(add, { target: { value: services.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(screen.getByText('Se agregó una línea de «Servicios públicos».')).toBeTruthy();
    fireEvent.change(lineOf('Servicios públicos').getByRole('textbox', { name: 'Concepto de Servicios públicos' }), { target: { value: 'Agua y luz' } });

    fireEvent.click(screen.getByRole('button', { name: 'Quitar la línea Arriendo del templo' }));
    expect(screen.getByText('Se quitó «Arriendo del templo» de este reparto.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Arriendo · Arriendo del templo' })).toBeNull();

    await waitFor(() => expect(lastSaved().lines.map((saved) => saved.concept)).toEqual(['', 'Tesorera Lucía Vargas', '', 'Agua y luz']));
    expect(lastSaved().lines[3]).toMatchObject({ lineItemId: services.id, ministryId: administration.id, parts: [{ accountId: 'a-ef', amount: '' }] });
  });

  it('folds the ministry of a payment, and hides it when only Administración is active', () => {
    show();

    const payment = lineOf('Nómina · Tesorera Lucía Vargas');
    expect(payment.getByText('Ministerio: Administración')).toBeTruthy();
    fireEvent.click(payment.getByRole('button', { name: 'Cambiar' }));
    fireEvent.change(payment.getByRole('combobox', { name: 'Ministerio' }), { target: { value: praise.id } });
    expect(payment.getByText('Ministerio: Alabanza')).toBeTruthy();
    expect(lineOf('Gabinete infantil').queryByText(/Ministerio/)).toBeNull();

    cleanup();
    show({ distribution: distribution({ ministries: [administration, { ...praise, active: false }] }) });
    expect(screen.queryByText(/Ministerio:/)).toBeNull();
  });

  it('asks for the concept of Otros gastos, which does not pass to the template', () => {
    show({ distribution: distribution({ lines: [line('0b6f6d3e-2a43-4d55-9f43-000000000009', others.id, 'a-ef', 150_000, { ministryId: administration.id })] }) });

    expect(lineOf('Otros gastos').getByRole('alert').textContent).toBe('Escriba el concepto: en Otros gastos es obligatorio.');
    expect(lineOf('Otros gastos').getByText('No pasa a la plantilla de la próxima reunión.')).toBeTruthy();
    expect(lineOf('Otros gastos').getByRole('textbox', { name: 'Concepto de Otros gastos' }).getAttribute('placeholder')).toBe('Obligatorio: ¿para qué es?');
  });

  it('says when it starts in zero, and when it could not save', async () => {
    save.mockResolvedValue({ error: 'La cuenta «Nequi viejo» está desactivada: elija otra.', done: 0 });
    show({ distribution: distribution({ fromPrevious: false }) });

    expect(screen.getByText('Es el primer reparto: salen todos los rubros activos en cero. Llene lo de esta quincena; se guarda solo.')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Concepto de Gabinete infantil' }), { target: { value: 'Materiales' } });
    await waitFor(() => expect(screen.getByText('La cuenta «Nequi viejo» está desactivada: elija otra.')).toBeTruthy());

    save.mockRejectedValue(new Error('offline'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Concepto de Gabinete infantil' }), { target: { value: 'Materiales y pintura' } });
    await waitFor(() =>
      expect(screen.getByText('No pudimos guardar el reparto. Revise la conexión a internet; lo que cambie se guarda al volver.')).toBeTruthy(),
    );
  });

  it('saves at once what is waiting when the page is hidden or left, so closing the tab loses nothing', async () => {
    show({ saveDelay: 60_000 });
    const amount = () => screen.getByRole('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' });

    fireEvent.change(amount(), { target: { value: '1300000' } });
    expect(save).not.toHaveBeenCalled();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(lastSaved().lines[2].parts).toEqual([{ accountId: 'a-np', amount: '1.300.000' }]);
    visibility.mockRestore();

    fireEvent.change(amount(), { target: { value: '1400000' } });
    window.dispatchEvent(new Event('pagehide'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(lastSaved().lines[2].parts).toEqual([{ accountId: 'a-np', amount: '1.400.000' }]);
  });

  it('saves at once what is waiting when the reconciliation is about to close, and says whether it could', async () => {
    const beforeClose = createRef<() => Promise<boolean>>();
    render(
      <DistributionSection
        reconciliationId="r1"
        distribution={distribution()}
        canWrite
        reloading={{ status: 'ready', retry: () => {} }}
        saveDelay={60_000}
        beforeClose={beforeClose}
      />,
    );
    const amount = () => screen.getByRole('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' });

    await expect(beforeClose.current!()).resolves.toBe(true);
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(amount(), { target: { value: '1300000' } });
    await expect(beforeClose.current!()).resolves.toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(lastSaved().lines[2].parts).toEqual([{ accountId: 'a-np', amount: '1.300.000' }]);

    save.mockResolvedValueOnce({ error: 'No se pudo guardar.', done: 0 });
    fireEvent.change(amount(), { target: { value: '1400000' } });
    await expect(beforeClose.current!()).resolves.toBe(false);
  });

  it('shows no old figure when the reconciliation could not be loaded again', () => {
    show({ status: 'failed' });

    expect(screen.getByText('No pudimos cargar el reparto')).toBeTruthy();
    expect(screen.getByText(/Lo que ya llenó está guardado\./)).toBeTruthy();
    expect(screen.queryByText(/\$\d/)).toBeNull();
  });

  it('shows the pastor the lines in text and the same figures, without forms', () => {
    show({ canWrite: false });

    expect(screen.getByText('Usted ve el reparto en modo de solo lectura.')).toBeTruthy();
    expect(lineOf('Arriendo · Arriendo del templo').getByText('Nequi del pastor $1.200.000')).toBeTruthy();
    expect(lineOf('Gabinete infantil').getByText('En cero')).toBeTruthy();
    expect(strip().getByTestId('left').textContent).toBe('$5.543.500');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('dividing a line between accounts (issue 166)', () => {
  const TREASURER_PAY = 'Nómina · Tesorera Lucía Vargas';
  const amountIn = (account: string) => screen.getByRole<HTMLInputElement>('textbox', { name: `Monto de Tesorera Lucía Vargas en ${account}` });

  it('adds a part in the first account the line does not use, shows the total of the line and saves both', async () => {
    show();
    const pay = lineOf(TREASURER_PAY);
    expect(pay.queryByText(/Total de la línea/)).toBeNull();
    expect(pay.queryByRole('button', { name: /Quitar la parte/ })).toBeNull();

    fireEvent.click(pay.getByRole('button', { name: 'Dividir' }));
    expect(amountIn('Efectivo').value).toBe('');
    fireEvent.change(amountIn('Efectivo'), { target: { value: '100000' } });

    expect(pay.getByTestId('line-total-parts').textContent).toBe('Total de la línea $500.000');
    expect(strip().getByTestId('left-a-ef').textContent).toBe('$3.006.000');
    expect(strip().getByTestId('left-a-nt').textContent).toBe('$2.237.500');
    await waitFor(() =>
      expect(lastSaved().lines[1].parts).toEqual([
        { accountId: 'a-nt', amount: '400.000' },
        { accountId: 'a-ef', amount: '100.000' },
      ]),
    );
  });

  it('edits the account and the amount of each part, offering only accounts the other parts do not use', async () => {
    show();
    const pay = lineOf(TREASURER_PAY);
    fireEvent.click(pay.getByRole('button', { name: 'Dividir' }));

    const options = (name: string) =>
      within(pay.getByRole('combobox', { name }))
        .getAllByRole('option')
        .map((option) => option.textContent);
    expect(options('Cuenta de Tesorera Lucía Vargas, parte 1')).toEqual(['Nequi del tesorero', 'Nequi del pastor']);
    expect(options('Cuenta de Tesorera Lucía Vargas, parte 2')).toEqual(['Efectivo', 'Nequi del pastor']);

    fireEvent.change(pay.getByRole('combobox', { name: 'Cuenta de Tesorera Lucía Vargas, parte 2' }), { target: { value: 'a-np' } });
    fireEvent.change(amountIn('Nequi del pastor'), { target: { value: '50000' } });
    fireEvent.change(amountIn('Nequi del tesorero'), { target: { value: '350000' } });

    expect(pay.getByTestId('line-total-parts').textContent).toBe('Total de la línea $400.000');
    expect(strip().getByTestId('left-a-np').textContent).toBe('$150.000');
    await waitFor(() =>
      expect(lastSaved().lines[1].parts).toEqual([
        { accountId: 'a-nt', amount: '350.000' },
        { accountId: 'a-np', amount: '50.000' },
      ]),
    );
  });

  it('keeps the same field, and its focus, when the account of a part changes', () => {
    show();
    const pay = lineOf(TREASURER_PAY);
    fireEvent.click(pay.getByRole('button', { name: 'Dividir' }));
    const account = pay.getByRole('combobox', { name: 'Cuenta de Tesorera Lucía Vargas, parte 2' });
    account.focus();

    fireEvent.change(account, { target: { value: 'a-np' } });

    expect(pay.getByRole('combobox', { name: 'Cuenta de Tesorera Lucía Vargas, parte 2' })).toBe(account);
    expect(document.activeElement).toBe(account);
  });

  it('removes a part, and Dividir is gone while the line uses every account', async () => {
    show();
    const pay = lineOf(TREASURER_PAY);
    fireEvent.click(pay.getByRole('button', { name: 'Dividir' }));
    fireEvent.click(pay.getByRole('button', { name: 'Dividir' }));
    expect(pay.queryByRole('button', { name: 'Dividir' })).toBeNull();

    fireEvent.click(pay.getByRole('button', { name: 'Quitar la parte de Nequi del tesorero' }));
    fireEvent.click(pay.getByRole('button', { name: 'Quitar la parte de Nequi del pastor' }));

    expect(pay.queryByRole('button', { name: /Quitar la parte/ })).toBeNull();
    expect(pay.queryByText(/Total de la línea/)).toBeNull();
    expect(pay.getByRole('button', { name: 'Dividir' })).toBeTruthy();
    expect(strip().getByTestId('left-a-nt').textContent).toBe('$2.637.500');
    await waitFor(() => expect(lastSaved().lines[1].parts).toEqual([{ accountId: 'a-ef', amount: '' }]));
  });

  it('shows the pastor the parts of a divided line in text, and its total', () => {
    const divided = line('0b6f6d3e-2a43-4d55-9f43-000000000008', payroll.id, 'a-ef', 1_800_000, {
      concept: 'Pastor Samuel Ortiz',
      parts: [
        { accountId: 'a-ef', amount: pesos(1_800_000) },
        { accountId: 'a-nt', amount: pesos(1_200_000) },
      ],
    });
    show({ canWrite: false, distribution: distribution({ lines: [divided] }) });

    const pay = lineOf('Nómina · Pastor Samuel Ortiz');
    expect(pay.getByText('Efectivo $1.800.000 + Nequi del tesorero $1.200.000')).toBeTruthy();
    expect(pay.getByText('$3.000.000')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the warning of an overdrawn account (issue 166)', () => {
  const warnings = () => screen.queryAllByTestId('overdraft').map((warning) => warning.textContent);
  const rentAmount = () => screen.getByRole('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' });

  it('says how much is missing in each overdrawn account, in its figure too, until it is fixed', async () => {
    show();
    expect(warnings()).toEqual([]);

    fireEvent.change(rentAmount(), { target: { value: '1600000' } });
    expect(warnings()).toEqual(['Faltan $200.000 en Nequi del pastor. Cambie la cuenta de alguna línea o baje un monto. No impide cerrar.']);
    expect(strip().getByTestId('left-a-np').textContent).toBe('Faltan $200.000');
    expect(totals().getByText('Faltan $200.000')).toBeTruthy();
    // It never blocks: what is typed is saved anyway.
    await waitFor(() => expect(lastSaved().lines[2].parts).toEqual([{ accountId: 'a-np', amount: '1.600.000' }]));

    fireEvent.change(screen.getByRole('textbox', { name: 'Monto de Tesorera Lucía Vargas en Nequi del tesorero' }), { target: { value: '3000000' } });
    expect(warnings()).toHaveLength(2);

    fireEvent.change(rentAmount(), { target: { value: '1400000' } });
    expect(warnings()).toEqual([expect.stringContaining('Faltan $362.500 en Nequi del tesorero.')]);
    expect(strip().getByTestId('left-a-np').textContent).toBe('$0');
  });

  it('shows it to the pastor too', () => {
    show({ canWrite: false, distribution: distribution({ lines: [line(LINES[2].id, rent.id, 'a-np', 1_600_000)] }) });

    expect(warnings()).toEqual([expect.stringContaining('Faltan $200.000 en Nequi del pastor.')]);
  });
});
