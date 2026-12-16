import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenDistribution } from '@/server/treasury';
import { ANSWER_LIMIT } from '../answer-limit';
import { createFundAction } from '../fondos/actions';
import { saveDistributionAction } from './actions';
import { DistributionSection } from './distribution-section';
import { LostDistributionNotice, UnsavedDistributionProvider } from './unsaved-distribution';

vi.mock('./actions', () => ({ saveDistributionAction: vi.fn() }));
vi.mock('../fondos/actions', () => ({ createFundAction: vi.fn() }));

const save = vi.mocked(saveDistributionAction);
const createFund = vi.mocked(createFundAction);

beforeEach(() => {
  save.mockReset();
  save.mockResolvedValue({ error: null, done: 1 });
  createFund.mockReset();
});
afterEach(cleanup);
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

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
  tithes: pesos(1_440_000),
  titheProposal: pesos(144_000),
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
      onFundCreated={() => {}}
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

  it('adds with Administración a line of a line item whose ministry was deactivated (issue 271)', async () => {
    const sound = item('r-sound', 'Sonido', { ministryId: praise.id });
    show({ distribution: distribution({ lineItems: [tithe, sound], ministries: [administration, { ...praise, active: false }] }) });

    fireEvent.change(screen.getByRole('combobox', { name: 'Agregar línea' }), { target: { value: sound.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    await waitFor(() => expect(lastSaved().lines.at(-1)).toMatchObject({ lineItemId: sound.id, ministryId: administration.id }));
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
        onFundCreated={() => {}}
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

describe('«Crear fondo» from the distribution (issue 174)', () => {
  const aid = item('r-aid', 'Ayuda social', { type: 'TRANSFER', ministryId: null, toFundId: 'f-aid', toFundName: 'Ayuda social' });
  const section = (onFundCreated: () => void, data = distribution(), status: 'ready' | 'failed' = 'ready') => (
    <DistributionSection
      reconciliationId="r1"
      distribution={data}
      canWrite
      reloading={{ status, retry: () => {} }}
      onFundCreated={onFundCreated}
      saveDelay={0}
    />
  );
  const dialog = () => within(screen.getByRole('dialog', { name: 'Crear fondo' }));
  function create(name: string) {
    fireEvent.click(screen.getByRole('button', { name: 'Crear fondo' }));
    fireEvent.change(dialog().getByRole('textbox', { name: 'Nombre' }), { target: { value: name } });
    fireEvent.click(dialog().getByRole('button', { name: 'Crear fondo' }));
  }

  it('creates the fund and adds its line in zero, marked «Fondo nuevo», keeping what was filled', async () => {
    createFund.mockResolvedValue({ error: null, done: 1, savedId: 'f-aid' });
    const reload = vi.fn();
    const { rerender } = render(section(reload));
    const rentAmount = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' });
    fireEvent.change(rentAmount(), { target: { value: '1300000' } });

    create('Ayuda social');
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(createFund.mock.calls[0][1].get('name')).toBe('Ayuda social');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    rerender(section(reload, distribution({ lineItems: [tithe, payroll, rent, services, cabinet, aid, others], lines: [] })));

    const added = lineOf('Ayuda social');
    expect(added.getByText('Fondo nuevo')).toBeTruthy();
    expect(added.getByText('Traslado a Ayuda social')).toBeTruthy();
    expect(added.getByRole<HTMLInputElement>('textbox', { name: 'Monto de Ayuda social en Efectivo' }).value).toBe('');
    expect(screen.getByText('Se creó el fondo «Ayuda social». Su línea quedó en el reparto en $0; lo ya llenado sigue igual.')).toBeTruthy();
    expect(rentAmount().value).toBe('1.300.000');
    expect(screen.getAllByText('Fondo nuevo')).toHaveLength(1);
    expect(screen.getAllByRole('group')).toHaveLength(LINES.length + 1);

    await waitFor(() => expect(lastSaved().lines).toHaveLength(LINES.length + 1));
    expect(lastSaved().lines[2].parts).toEqual([{ accountId: 'a-np', amount: '1.300.000' }]);
    expect(lastSaved().lines.at(-1)).toMatchObject({
      lineItemId: aid.id,
      concept: '',
      ministryId: null,
      parts: [{ accountId: 'a-ef', amount: '' }],
    });
  });

  it('adds the line once, also when the reconciliation could only be loaded on a second try', async () => {
    createFund.mockResolvedValue({ error: null, done: 1, savedId: 'f-aid' });
    const reload = vi.fn();
    const { rerender } = render(section(reload));
    create('Ayuda social');
    await waitFor(() => expect(reload).toHaveBeenCalled());

    rerender(section(reload, distribution(), 'failed'));
    const loaded = () => distribution({ lineItems: [...distribution().lineItems, aid] });
    rerender(section(reload, loaded()));
    rerender(section(reload, loaded()));

    expect(screen.getAllByRole('group', { name: 'Ayuda social' })).toHaveLength(1);
  });

  it('keeps the window open with the reason when the fund is refused, and adds nothing', async () => {
    createFund.mockResolvedValue({ error: 'Ya hay un fondo con ese nombre. Use otro.', done: 0 });
    const reload = vi.fn();
    render(section(reload));

    create('Gabinete infantil');

    await waitFor(() => expect(dialog().getByRole('alert').textContent).toBe('Ya hay un fondo con ese nombre. Use otro.'));
    expect(reload).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('the line of the tithe of tithes (issue 167)', () => {
  const HOW = 'Propuesto: 10 % de los diezmos ($1.440.000), truncado a miles.';
  const amount = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Monto de Diezmo de diezmos en Efectivo' });
  const use = (figure: string) => screen.queryByRole('button', { name: `Usar ${figure}` });
  const section = (data: OpenDistribution) => (
    <DistributionSection
      reconciliationId="r1"
      distribution={data}
      canWrite
      reloading={{ status: 'ready', retry: () => {} }}
      onFundCreated={() => {}}
      saveDelay={0}
    />
  );
  const afterAnotherTithe = (extra: Partial<OpenDistribution> = {}) =>
    distribution({
      tithes: pesos(2_000_000),
      titheProposal: pesos(200_000),
      lines: [line('0b6f6d3e-2a43-4d55-9f43-000000000009', tithe.id, 'a-ef', 200_000), ...LINES.slice(1)],
      ...extra,
    });

  it('says how the proposal was worked out, only on that line, and offers nothing while it holds it', () => {
    show();

    expect(lineOf('Diezmo de diezmos').getByText(HOW)).toBeTruthy();
    expect(screen.getAllByText(HOW)).toHaveLength(1);
    expect(use('$144.000')).toBeNull();
  });

  it.each([['100000'], ['']])('offers the proposal again when the amount is «%s», and saves it back', async (changed) => {
    show();

    fireEvent.change(amount(), { target: { value: changed } });
    fireEvent.click(use('$144.000')!);

    expect(amount().value).toBe('144.000');
    expect(use('$144.000')).toBeNull();
    await waitFor(() => expect(lastSaved().lines[0].parts).toEqual([{ accountId: 'a-ef', amount: '144.000' }]));
  });

  it('puts the proposal back in one account when the line was divided', () => {
    show();

    fireEvent.click(lineOf('Diezmo de diezmos').getByRole('button', { name: 'Dividir' }));
    fireEvent.change(amount(), { target: { value: '100000' } });
    fireEvent.click(use('$144.000')!);

    expect(amount().value).toBe('144.000');
    expect(lineOf('Diezmo de diezmos').getAllByRole('textbox')).toHaveLength(1);
  });

  it('shows the pastor the amount, without the proposal nor its button', () => {
    show({ canWrite: false, distribution: distribution({ titheProposal: pesos(150_000) }) });

    expect(lineOf('Diezmo de diezmos').getByText('Efectivo $144.000')).toBeTruthy();
    expect(screen.queryByText(/Propuesto:/)).toBeNull();
    expect(use('$150.000')).toBeNull();
  });

  it('follows the count while the treasurer has not changed anything, without saving', () => {
    const { rerender } = render(section(distribution()));

    rerender(section(afterAnotherTithe()));

    expect(amount().value).toBe('200.000');
    expect(save).not.toHaveBeenCalled();
  });

  it('never overwrites what the treasurer changed, and offers the new proposal', async () => {
    const { rerender } = render(section(distribution()));
    fireEvent.change(amount(), { target: { value: '100000' } });
    await waitFor(() => expect(save).toHaveBeenCalled());

    rerender(section(afterAnotherTithe()));

    expect(amount().value).toBe('100.000');
    expect(use('$200.000')).toBeTruthy();
  });

  it('keeps the saved lines when the count changes', () => {
    const { rerender } = render(section(distribution({ saved: true })));

    rerender(section(afterAnotherTithe({ saved: true, lines: LINES })));

    expect(amount().value).toBe('144.000');
    expect(use('$200.000')).toBeTruthy();
  });

  const offered = () =>
    within(screen.getByRole('combobox', { name: 'Agregar línea' }))
      .getAllByRole('option')
      .map((option) => option.textContent);

  it('is not offered by «Agregar línea» while the distribution has it, and is again once removed (issue 228)', () => {
    show();
    expect(offered()).not.toContain('Diezmo de diezmos · traslado');
    expect(offered()).toContain('Nómina');
    expect(offered()).toContain('Gabinete infantil · traslado');

    fireEvent.click(screen.getByRole('button', { name: 'Quitar la línea Diezmo de diezmos' }));
    expect(offered()).toContain('Diezmo de diezmos · traslado');

    fireEvent.change(screen.getByRole('combobox', { name: 'Agregar línea' }), { target: { value: tithe.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(offered()).not.toContain('Diezmo de diezmos · traslado');
  });

  it('goes back as the first line when it is added again, in zero', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar la línea Diezmo de diezmos' }));

    fireEvent.change(screen.getByRole('combobox', { name: 'Agregar línea' }), { target: { value: tithe.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(screen.getAllByRole('group')[0].getAttribute('aria-label')).toBe('Diezmo de diezmos');
    expect(amount().value).toBe('');
    expect(use('$144.000')).toBeTruthy();
    await waitFor(() => expect(lastSaved().lines.map((saved) => saved.lineItemId)[0]).toBe(tithe.id));
  });
});

describe('back in the screen, when the saved distribution arrives late (issue 280)', () => {
  const saved = distribution({ saved: true, fromPrevious: false, lines: [{ ...LINES[1], concept: 'Pastor Samuel Ortiz' }] });
  const section = (data: OpenDistribution) => (
    <DistributionSection
      reconciliationId="r1"
      distribution={data}
      canWrite
      reloading={{ status: 'ready', retry: () => {} }}
      onFundCreated={() => {}}
      saveDelay={0}
    />
  );

  it('shows it, and says it is saved, while the treasurer has not changed anything', () => {
    const { rerender } = render(section(distribution()));

    rerender(section(saved));

    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Nómina' }).value).toBe('Pastor Samuel Ortiz');
    expect(screen.queryByRole('group', { name: /^Arriendo/ })).toBeNull();
    expect(screen.getByText('Guardado · la conciliación sigue abierta')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it('takes no change until what is on screen is confirmed with the server', () => {
    const props = {
      reconciliationId: 'r1',
      distribution: distribution(),
      canWrite: true,
      onFundCreated: () => {},
      saveDelay: 0,
    };
    const { rerender } = render(<DistributionSection {...props} reloading={{ status: 'ready', retry: () => {}, confirming: true }} />);
    const controls = () => [
      screen.getByRole('textbox', { name: 'Concepto de Nómina' }),
      screen.getByRole('textbox', { name: 'Monto de Arriendo del templo en Nequi del pastor' }),
      screen.getByRole('combobox', { name: 'Cuenta de Arriendo del templo' }),
      screen.getByRole('button', { name: 'Quitar la línea Arriendo del templo' }),
      screen.getByRole('button', { name: 'Agregar' }),
      screen.getByRole('button', { name: 'Crear fondo' }),
    ];
    expect(controls().filter((control) => !control.matches(':disabled'))).toEqual([]);

    rerender(<DistributionSection {...props} reloading={{ status: 'ready', retry: () => {}, confirming: false }} />);
    expect(controls().filter((control) => control.matches(':disabled'))).toEqual([]);
  });

  it('keeps what is being typed while a save is on its way and older lines arrive', async () => {
    let finish = () => {};
    save.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve({ error: null, done: 1 }))));
    const { rerender } = render(section(saved));
    const concept = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Nómina' });
    fireEvent.change(concept(), { target: { value: 'Pastor Samuel' } });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    fireEvent.change(concept(), { target: { value: 'Pastor Samuel Ortiz Ruiz' } });
    rerender(section({ ...saved, lines: LINES }));

    expect(concept().value).toBe('Pastor Samuel Ortiz Ruiz');
    finish();
    await waitFor(() => expect(lastSaved().lines.map((line) => line.concept)).toEqual(['Pastor Samuel Ortiz Ruiz']));
  });
});

const realSetTimeout = setTimeout;
const slowMachine = () => act(() => new Promise<void>((resolve) => void realSetTimeout(resolve, 120)));

describe('the notice of the distribution while there are changes to save (issue 288)', () => {
  const SAVED = 'Guardado · la conciliación sigue abierta';
  const concept = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Nómina' });
  const type = (value: string) => fireEvent.change(concept(), { target: { value } });

  it('does not say it is saved from the change until the server confirms', async () => {
    vi.useFakeTimers();
    show({ distribution: distribution({ saved: true }), saveDelay: 50 });
    expect(screen.getByText(SAVED)).toBeTruthy();

    type('Pastor Samuel');
    await slowMachine();

    expect(screen.queryByText(SAVED)).toBeNull();
    expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy();
    await pass(50);
    expect(screen.getByText(SAVED)).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not say it is saved when an earlier save is confirmed and a later change is still waiting', async () => {
    let finish = () => {};
    save.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve({ error: null, done: 1 }))));
    vi.useFakeTimers();
    show({ saveDelay: 50 });
    type('Pastor Samuel');
    await pass(50);
    expect(save).toHaveBeenCalledTimes(1);

    type('Pastor Samuel Ortiz');
    await slowMachine();
    await act(async () => finish());

    expect(screen.queryByText(SAVED)).toBeNull();
    expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy();
    await pass(50);
    expect(screen.getByText(SAVED)).toBeTruthy();
    expect(lastSaved().lines[1].concept).toBe('Pastor Samuel Ortiz');
  });

  it('does not say it is saved when the save fails, not even after another change', async () => {
    vi.useFakeTimers();
    save.mockRejectedValueOnce(new Error('offline'));
    show({ distribution: distribution({ saved: true }), saveDelay: 50 });
    type('Pastor Samuel');
    await pass(50);
    expect(screen.getByRole('alert').textContent).toContain('No pudimos guardar el reparto.');
    expect(screen.queryByText(SAVED)).toBeNull();

    type('Pastor Samuel Ortiz');
    await slowMachine();

    expect(screen.queryByText(SAVED)).toBeNull();
    expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeTruthy();
    await pass(50);
    expect(screen.getByText(SAVED)).toBeTruthy();
  });
});

const leaving = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('closing or reloading the tab with changes to save (issue 293)', () => {
  const concept = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Nómina' });
  const type = (value: string) => fireEvent.change(concept(), { target: { value } });
  const held = () => {
    let finish = () => {};
    save.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve({ error: null, done: 1 }))));
    return () => act(async () => finish());
  };

  it('warns from the change until the server confirms the last one', async () => {
    vi.useFakeTimers();
    const first = held();
    const second = held();
    show({ saveDelay: 50 });
    expect(leaving()).toBe(false);

    type('Pastor Samuel');
    expect(leaving()).toBe(true);
    await pass(50);
    expect(save).toHaveBeenCalledTimes(1);
    expect(leaving()).toBe(true);

    type('Pastor Samuel Ortiz');
    await slowMachine();
    await first();
    expect(save).toHaveBeenCalledTimes(1);
    expect(leaving()).toBe(true);
    await pass(50);
    expect(save).toHaveBeenCalledTimes(2);
    expect(leaving()).toBe(true);
    await second();

    expect(leaving()).toBe(false);
  });

  it('keeps warning after leaving the screen until the change waiting in line is saved', async () => {
    vi.useFakeTimers();
    const first = held();
    const second = held();
    const { unmount } = show({ saveDelay: 50 });
    type('Pastor Samuel');
    await slowMachine();
    expect(save).not.toHaveBeenCalled();
    await pass(50);
    expect(save).toHaveBeenCalledTimes(1);
    type('Pastor Samuel Ortiz');

    unmount();
    expect(leaving()).toBe(true);
    await first();
    expect(save).toHaveBeenCalledTimes(2);
    expect(leaving()).toBe(true);
    await second();

    expect(lastSaved().lines[1].concept).toBe('Pastor Samuel Ortiz');
    expect(leaving()).toBe(false);
  });

  it('keeps warning while a save has failed, and stops when the retry goes through', async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    show();
    type('Pastor Samuel');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeTruthy());
    expect(leaving()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));

    await waitFor(() => expect(leaving()).toBe(false));
  });

});

describe('leaving the screen with a change that could not be saved (issue 298)', () => {
  const concept = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Nómina' });
  const type = (value: string) => fireEvent.change(concept(), { target: { value } });
  const retryButton = () => screen.queryByRole('button', { name: 'Intentar de nuevo' });

  function app() {
    const beforeClose = createRef<() => Promise<boolean>>();
    const section = (
      screenProps: { distribution?: OpenDistribution; reconciliationId?: string; confirming?: boolean; status?: 'ready' | 'failed' } | null,
      screen?: { openId: string | null; confirmed: boolean },
      owner = 'church-1:user-1',
    ) => (
      <UnsavedDistributionProvider owner={owner}>
        {screen && <LostDistributionNotice {...screen} />}
        {screenProps && (
          <DistributionSection
            key={screenProps.reconciliationId ?? 'r1'}
            reconciliationId={screenProps.reconciliationId ?? 'r1'}
            distribution={screenProps.distribution ?? distribution()}
            canWrite
            reloading={{ status: screenProps.status ?? 'ready', retry: () => {}, confirming: screenProps.confirming ?? false }}
            onFundCreated={() => {}}
            saveDelay={0}
            beforeClose={beforeClose}
          />
        )}
      </UnsavedDistributionProvider>
    );
    const view = render(section({}));
    return {
      canClose: () => act(() => beforeClose.current!()),
      leave: () => view.rerender(section(null)),
      switchTo: (owner: string) => view.rerender(section(null, undefined, owner)),
      enterAs: (owner: string) => view.rerender(section({}, undefined, owner)),
      close: () => view.unmount(),
      arrive: (openId: string | null, confirmed = true) => view.rerender(section(null, { openId, confirmed })),
      enter: (props: Parameters<typeof section>[0] = {}) => view.rerender(section(props)),
    };
  }

  async function failToSave(value: string) {
    save.mockRejectedValueOnce(new Error('offline'));
    type(value);
    await waitFor(() => expect(retryButton()).toBeTruthy());
  }

  it('shows it again on return, says it was not saved, and saves it on retry', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor Samuel');

    leave();
    expect(leaving()).toBe(true);
    enter();

    expect(concept().value).toBe('Pastor Samuel');
    expect(screen.getByText(/quedó un cambio del reparto sin guardar/)).toBeTruthy();
    fireEvent.click(retryButton()!);
    await waitFor(() => expect(leaving()).toBe(false));
    expect(lastSaved().lines[1].concept).toBe('Pastor Samuel');
    expect(screen.queryByText(/quedó un cambio del reparto sin guardar/)).toBeNull();
    leave();
    enter();
    expect(concept().value).toBe('Tesorera Lucía Vargas');
    expect(retryButton()).toBeNull();
  });

  it('keeps it when the save fails after leaving the screen', async () => {
    let fail = () => {};
    save.mockReturnValueOnce(new Promise((_, reject) => (fail = () => reject(new Error('offline')))));
    const { leave, enter } = app();
    type('Pastor Samuel');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    leave();
    await act(async () => fail());
    expect(leaving()).toBe(true);
    enter();

    expect(concept().value).toBe('Pastor Samuel');
  });

  const savedWith = (value: string) =>
    distribution({ saved: true, lines: LINES.map((one, at) => (at === 1 ? { ...one, concept: value } : one)) });

  it('does not overwrite a newer distribution saved some other way, and says the change was lost', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor Samuel');

    leave();
    enter({ distribution: savedWith('Tesorera Marta Díaz') });

    expect(concept().value).toBe('Tesorera Marta Díaz');
    expect(screen.getByText(/ya hay un reparto más nuevo/)).toBeTruthy();
    expect(retryButton()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByText(/ya hay un reparto más nuevo/)).toBeNull();
    await waitFor(() => expect(leaving()).toBe(false));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('shows it again over the saved distribution it was made from', async () => {
    const { leave, enter } = app();
    enter({ distribution: savedWith('Tesorera Marta Díaz') });
    await failToSave('Pastor Samuel');

    leave();
    enter({ distribution: savedWith('Tesorera Marta Díaz') });

    expect(concept().value).toBe('Pastor Samuel');
    expect(screen.queryByText(/ya hay un reparto más nuevo/)).toBeNull();
  });

  it('shows it again when the server has an earlier change of the same screen whose answer was lost', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor');
    await failToSave('Pastor Samuel');

    leave();
    enter({ distribution: savedWith('Pastor') });

    expect(concept().value).toBe('Pastor Samuel');
    expect(screen.queryByText(/ya hay un reparto más nuevo/)).toBeNull();
  });

  it('does not show it again when the saved one already has it', async () => {
    const { leave, enter } = app();
    await failToSave('  Pastor   Samuel ');

    leave();
    enter({ distribution: savedWith('Pastor Samuel') });

    expect(concept().value).toBe('Pastor Samuel');
    expect(retryButton()).toBeNull();
    expect(screen.queryByText(/quedó un cambio del reparto sin guardar/)).toBeNull();
    await waitFor(() => expect(leaving()).toBe(false));
  });

  it('does not come back after a later change of the returned screen is saved', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor');

    leave();
    enter();
    type('Pastor Samuel');
    await waitFor(() => expect(leaving()).toBe(false));
    leave();
    enter({ distribution: savedWith('Pastor Samuel') });

    expect(concept().value).toBe('Pastor Samuel');
    expect(retryButton()).toBeNull();
  });

  it('drops it and says so once the server confirms that reconciliation is no longer open', async () => {
    const { leave, arrive, enter } = app();
    await failToSave('Pastor Samuel');
    leave();

    arrive(null, false);
    expect(screen.queryByText(/esa conciliación ya se cerró/)).toBeNull();
    expect(leaving()).toBe(true);
    arrive(null);

    expect(screen.getByText(/esa conciliación ya se cerró/)).toBeTruthy();
    expect(leaving()).toBe(false);
    enter();
    expect(concept().value).toBe('Tesorera Lucía Vargas');
    expect(retryButton()).toBeNull();
  });

  it('keeps it while its reconciliation is still the open one', async () => {
    const { leave, arrive } = app();
    await failToSave('Pastor Samuel');
    leave();

    arrive('r1');

    expect(screen.queryByText(/esa conciliación ya se cerró/)).toBeNull();
    expect(leaving()).toBe(true);
  });

  const failLater = () => {
    let fail = () => {};
    save.mockReturnValueOnce(new Promise((_, reject) => (fail = () => reject(new Error('offline')))));
    return () => act(async () => fail());
  };

  it('shows it when the save fails after coming back to the screen', async () => {
    const fail = failLater();
    const { leave, enter } = app();
    type('Pastor Samuel');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    leave();
    enter();

    await fail();

    expect(concept().value).toBe('Pastor Samuel');
    expect(screen.getByText(/quedó un cambio del reparto sin guardar/)).toBeTruthy();
    expect(retryButton()).toBeTruthy();
  });

  it('does not overwrite what was typed after coming back when an earlier save fails late', async () => {
    const fail = failLater();
    const { leave, enter } = app();
    type('Pastor');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    leave();
    enter();
    type('Tesorera Marta Díaz');

    await fail();

    expect(concept().value).toBe('Tesorera Marta Díaz');
    expect(screen.getByText(/ya hay un reparto más nuevo/)).toBeTruthy();
  });

  it('does not let the reconciliation close before it is back on screen', async () => {
    const { leave, enter, canClose } = app();
    await failToSave('Pastor Samuel');
    leave();

    enter({ confirming: true });
    expect(await canClose()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    enter();

    expect(await canClose()).toBe(true);
    expect(lastSaved().lines[1].concept).toBe('Pastor Samuel');
  });

  it('does not say what was filled is saved when the screen cannot load and a change is held', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor Samuel');
    leave();

    enter({ status: 'failed' });

    expect(screen.queryByText(/Lo que ya llenó está guardado/)).toBeNull();
    expect(screen.getByText(/El último cambio no se guardó/)).toBeTruthy();
  });

  it('forgets it when the church or the person changes', async () => {
    const { leave, switchTo, enterAs } = app();
    await failToSave('Pastor Samuel');
    leave();

    switchTo('church-2:user-1');
    await waitFor(() => expect(leaving()).toBe(false));
    enterAs('church-2:user-1');

    expect(concept().value).toBe('Tesorera Lucía Vargas');
    expect(retryButton()).toBeNull();
  });

  it('forgets it when the person signs out, even if the save fails afterwards', async () => {
    const fail = failLater();
    const { close } = app();
    type('Pastor Samuel');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    close();
    await fail();

    expect(leaving()).toBe(false);
  });

  it('does not show it in another reconciliation', async () => {
    const { leave, enter } = app();
    await failToSave('Pastor Samuel');

    leave();
    enter({ reconciliationId: 'r2' });

    expect(concept().value).toBe('Tesorera Lucía Vargas');
    expect(retryButton()).toBeNull();
  });
});

describe('«Crear fondo» sin conexión (issue 281)', () => {
  it('dice que no se creó y conserva lo escrito', async () => {
    createFund.mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Crear fondo' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Crear fondo' }));
    fireEvent.change(dialog.getByLabelText('Nombre'), { target: { value: 'Ayuda social' } });
    fireEvent.change(dialog.getByLabelText('Saldo inicial (opcional)'), { target: { value: '50000' } });

    fireEvent.click(dialog.getByRole('button', { name: 'Crear fondo' }));

    expect((await dialog.findByText(/No se creó/)).textContent).toBe('No se creó el fondo. Revise la conexión e intente de nuevo.');
    expect(dialog.getByLabelText<HTMLInputElement>('Nombre').value).toBe('Ayuda social');
    expect(dialog.getByLabelText<HTMLInputElement>('Saldo inicial (opcional)').value).toBe('50.000');
  });
});

describe('un guardado del reparto sin respuesta (issue 338)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deja de decir «Guardando…», conserva el cambio y ofrece intentarlo de nuevo', async () => {
    save.mockReturnValueOnce(new Promise(() => {}));
    show();
    const concept = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Concepto de Gabinete infantil' });
    fireEvent.change(concept(), { target: { value: 'Materiales' } });
    await act(() => vi.advanceTimersByTimeAsync(ANSWER_LIMIT * 2));

    expect(screen.getByRole('alert').textContent).toContain('No pudimos guardar el reparto.');
    expect(concept().value).toBe('Materiales');

    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
