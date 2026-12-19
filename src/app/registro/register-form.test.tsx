import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMAIL_TAKEN_MESSAGE, TOO_MANY_ATTEMPTS_MESSAGE, UNCHECKED_MESSAGE } from '@/domain/church-signup';
import { INITIAL_FORM_STATE, type FormState } from '../(app)/form-state';
import { RegisterForm, type RegisterFormProps } from './register-form';

const alfoli = { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' };

const FIELDS = {
  'Nombre de la iglesia': 'Casa de Oración Ejemplo',
  Ciudad: 'Ciudad de Prueba',
  Dirección: 'Calle 1 # 2-3',
  Teléfono: '300 000 0000',
  'Correo de la iglesia': 'iglesia@ejemplo.test',
  'Representante legal o pastor responsable': 'Pastor Ejemplo',
  'Su nombre': 'Ana Prueba',
  'Su correo': 'ana@ejemplo.test',
  Clave: 'clave-segura-123',
};

const resolving = (state: FormState) => vi.fn<RegisterFormProps['action']>().mockResolvedValue(state);

function setup(action: RegisterFormProps['action'] = resolving(INITIAL_FORM_STATE)) {
  render(<RegisterForm action={action} alfoli={alfoli} />);
  return action;
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fillAll = () => Object.entries(FIELDS).forEach(([label, value]) => type(label, value));
const checkboxes = () => screen.getAllByRole('checkbox');
const checkAll = () => checkboxes().forEach((box) => fireEvent.click(box));
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar la iglesia' }));
const sent = (action: ReturnType<typeof resolving>) => action.mock.calls[0][1];

afterEach(cleanup);

describe('the registration page', () => {
  it('asks for the church, the treasurer and the three texts, in three numbered blocks', () => {
    setup();

    expect(screen.getByRole('heading', { name: 'Registre su iglesia' })).toBeTruthy();
    for (const title of ['1. La iglesia', '2. Usted, el tesorero', '3. Los textos']) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    }
    for (const label of Object.keys(FIELDS)) expect(screen.getByLabelText(label)).toBeTruthy();
    expect(screen.getByLabelText(/^NIT/)).toBeTruthy();
    expect(screen.getByText('(opcional)', { exact: false })).toBeTruthy();
    expect(screen.getByLabelText('Clave').getAttribute('type')).toBe('password');
    expect(checkboxes()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Registrar la iglesia' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/login');
  });

  it('sends what was written and the texts that were checked', async () => {
    const action = resolving(INITIAL_FORM_STATE);
    setup(action);
    fillAll();
    type(/^NIT/, '900.123.456-7');
    checkAll();

    submit();

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const form = sent(action);
    expect(form.get('churchName')).toBe('Casa de Oración Ejemplo');
    expect(form.get('nit')).toBe('900.123.456-7');
    expect(form.get('city')).toBe('Ciudad de Prueba');
    expect(form.get('churchEmail')).toBe('iglesia@ejemplo.test');
    expect(form.get('representative')).toBe('Pastor Ejemplo');
    expect(form.get('name')).toBe('Ana Prueba');
    expect(form.get('email')).toBe('ana@ejemplo.test');
    expect(form.get('password')).toBe('clave-segura-123');
    expect(form.getAll('text')).toEqual(['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE']);
  });

  it('shows «Registrando…» and keeps the button off while the answer is on its way', async () => {
    let answer!: (state: FormState) => void;
    const action = vi.fn<RegisterFormProps['action']>(() => new Promise<FormState>((resolve) => (answer = resolve)));
    setup(action);
    fillAll();
    checkAll();

    submit();

    const busy = await screen.findByRole('button', { name: 'Registrando…' });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(busy);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => answer(INITIAL_FORM_STATE));
    expect(await screen.findByRole('button', { name: 'Registrar la iglesia' })).toBeTruthy();
  });

  it('marks the text that is missing and the email in use, says so in one line and keeps what was written', async () => {
    const fields = { ALFOLI_NOTICE: UNCHECKED_MESSAGE, email: EMAIL_TAKEN_MESSAGE };
    const action = resolving({ error: 'Falta: marcar el aviso de Alfolí y usar otro correo.', done: 0, fields });
    setup(action);
    fillAll();
    fireEvent.click(checkboxes()[0]);
    fireEvent.click(checkboxes()[2]);

    submit();

    const summary = await screen.findByText('Falta: marcar el aviso de Alfolí y usar otro correo.');
    expect(summary.closest('[role="alert"]')).not.toBeNull();
    expect(action).toHaveBeenCalled();
    const email = screen.getByLabelText('Su correo');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(EMAIL_TAKEN_MESSAGE).getAttribute('role')).toBe('alert');
    expect(screen.getAllByText(UNCHECKED_MESSAGE)).toHaveLength(1);
    expect((screen.getByLabelText('Su nombre') as HTMLInputElement).value).toBe('Ana Prueba');
    expect((screen.getByLabelText('Clave') as HTMLInputElement).value).toBe('clave-segura-123');
    expect(checkboxes().map((box) => (box as HTMLInputElement).checked)).toEqual([true, false, true]);
  });

  it('says the limit was reached and keeps what was written', async () => {
    setup(resolving({ error: TOO_MANY_ATTEMPTS_MESSAGE, done: 0 }));
    fillAll();
    checkAll();

    submit();

    expect((await screen.findByText(TOO_MANY_ATTEMPTS_MESSAGE)).closest('[role="alert"]')).not.toBeNull();
    expect((screen.getByLabelText('Nombre de la iglesia') as HTMLInputElement).value).toBe('Casa de Oración Ejemplo');
  });

  it('reads each text in a window, filled with what is written so far, without losing it', () => {
    setup();
    type('Nombre de la iglesia', 'Casa de Oración Ejemplo');
    type('Representante legal o pastor responsable', 'Pastor Ejemplo');

    fireEvent.click(screen.getByRole('button', { name: /Leer: Términos y contrato/ }));

    const reader = screen.getByRole('dialog');
    expect(reader.textContent).toContain('Casa de Oración Ejemplo');
    expect(reader.textContent).toContain('Pastor Ejemplo');
    expect(reader.textContent).toContain('alfoli@ejemplo.test');
    fireEvent.click(within(reader).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByLabelText('Nombre de la iglesia') as HTMLInputElement).value).toBe('Casa de Oración Ejemplo');
  });

  it('says the connection failed without losing what was written', async () => {
    setup(vi.fn<RegisterFormProps['action']>().mockRejectedValue(new TypeError('Failed to fetch')));
    fillAll();
    checkAll();

    submit();

    const failure = await screen.findByText('No pudimos registrar la iglesia. Revise la conexión e intente de nuevo.');
    expect(failure.closest('[role="alert"]')).not.toBeNull();
    expect((screen.getByLabelText('Su correo') as HTMLInputElement).value).toBe('ana@ejemplo.test');
  });
});
