import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileError from './error';
import ProfileLoading from './loading';
import ProfilePage, { metadata } from './page';

const { router, requireAppAccess, changePasswordAction, changeNameAction } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  requireAppAccess: vi.fn(),
  changePasswordAction: vi.fn(),
  changeNameAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => router, unstable_rethrow: () => {} }));
vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('./actions', () => ({ changePasswordAction, changeNameAction }));

/** Invented data: never a real member or treasurer of the pilot church. */
const USER = { name: 'Lucía Vargas', email: 'lucia.vargas@correo.com' };
const CHURCH = 'Iglesia de Prueba';

async function renderProfile(role: 'TREASURER' | 'PASTOR') {
  requireAppAccess.mockResolvedValue({ user: USER, church: { name: CHURCH, role } });
  return render(await ProfilePage());
}

/** What the card says for each datum: its label and the lines under it. */
function data(): Record<string, string[]> {
  const card = screen.getByRole('region', { name: 'Sus datos' });
  return Object.fromEntries(
    within(card)
      .getAllByRole('term')
      .map((term) => {
        const lines: string[] = [];
        for (let next = term.nextElementSibling; next; next = next.nextElementSibling) lines.push(next.textContent ?? '');
        return [term.textContent ?? '', lines];
      }),
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('Perfil (ALF-93)', () => {
  it('the tab says Perfil', () => {
    expect(metadata.title).toBe('Perfil');
  });

  it('the treasurer reads their name, email with its note, role and church', async () => {
    await renderProfile('TREASURER');

    expect(screen.getByRole('heading', { level: 1, name: 'Perfil' })).toBeTruthy();
    expect(data()).toEqual({
      Nombre: ['Lucía Vargas'],
      Correo: ['lucia.vargas@correo.com', 'Con este correo entra a Alfolí. No se puede cambiar.'],
      Rol: ['Tesorero'],
      Iglesia: [CHURCH],
    });
  });

  it('the pastor reads the same, with the role that only reads', async () => {
    await renderProfile('PASTOR');

    expect(data().Rol).toEqual(['Pastor · solo consulta']);
    expect(data().Nombre).toEqual(['Lucía Vargas']);
    expect(data().Iglesia).toEqual([CHURCH]);
  });

  it('the email, the role and the church are only shown', async () => {
    await renderProfile('TREASURER');

    expect(screen.getByRole('region', { name: 'Sus datos' }).querySelectorAll('input, button, form')).toHaveLength(0);
  });

  it('a phone goes back to Más', async () => {
    await renderProfile('TREASURER');

    expect(screen.getByRole('link', { name: 'Más' }).getAttribute('href')).toBe('/mas');
  });

  it('while it loads, says so under the title', () => {
    render(<ProfileLoading />);

    expect(screen.getByRole('heading', { level: 1, name: 'Perfil' })).toBeTruthy();
    expect(screen.getByLabelText('Cargando su perfil').getAttribute('aria-busy')).toBe('true');
  });

  it('when it does not load, says what to do and asks the server again', () => {
    const reset = vi.fn();
    render(<ProfileError error={new Error('sin conexión')} reset={reset} />);

    expect(screen.getByRole('heading', { name: 'No pudimos cargar su perfil' })).toBeTruthy();
    expect(screen.getByText('Revise la conexión a internet e intente de nuevo.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label, { selector: 'input' });
const submit = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Cambiar clave' });
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

function fill(current: string, next: string, repeated = next) {
  type('Clave actual', current);
  type('Clave nueva', next);
  type('Repita la clave nueva', repeated);
}

/** Presses «Cambiar clave» and waits for the answer. */
const send = () => act(async () => void fireEvent.click(submit()));

/**
 * An answer that waits for the test. It must be given at the end: React keeps
 * every later transition pending while an earlier one is unfinished.
 */
function held(action: typeof changeNameAction) {
  let answer!: (value: unknown) => void;
  action.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  return () => act(async () => answer({ ok: false, errors: [] }));
}

const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent);

describe('Cambiar la clave (ALF-96)', () => {
  // With braces: a hook that returns a function (the mock) would run it as a cleanup.
  beforeEach(() => {
    changePasswordAction.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it.each(['TREASURER', 'PASTOR'] as const)('the %s has the three fields and what happens to the other sessions', async (role) => {
    await renderProfile(role);

    for (const label of ['Clave actual', 'Clave nueva', 'Repita la clave nueva']) expect(field(label).type).toBe('password');
    expect(field('Clave actual').autocomplete).toBe('current-password');
    expect(field('Clave nueva').autocomplete).toBe('new-password');
    expect(screen.getByText('De 8 a 128 caracteres.')).toBeTruthy();
    expect(
      screen.getByText('Al cambiarla se cierra su sesión en los otros equipos. En este sigue abierta.'),
    ).toBeTruthy();
  });

  it('tells the pastor that it changes nothing of the treasury', async () => {
    const note = 'Cambiar su nombre o su clave no cambia lo que puede hacer en la tesorería: sigue siendo solo consulta.';
    await renderProfile('PASTOR');
    expect(screen.getByText(note)).toBeTruthy();
    cleanup();
    await renderProfile('TREASURER');
    expect(screen.queryByText(note)).toBeNull();
  });

  it('the button waits for something written in any of the three', async () => {
    await renderProfile('TREASURER');
    expect(submit().disabled).toBe(true);

    for (const label of ['Clave actual', 'Clave nueva', 'Repita la clave nueva']) {
      type(label, 'a');
      expect(submit().disabled).toBe(false);
      type(label, '');
      expect(submit().disabled).toBe(true);
    }
  });

  it('says what is wrong under each field without asking the server, until it is written again', async () => {
    await renderProfile('TREASURER');
    fill('', 'corta', 'corto');
    await send();

    expect(alerts()).toEqual([
      'Escriba su clave actual.',
      'La clave nueva debe tener al menos 8 caracteres.',
      'Las dos claves nuevas no son iguales.',
    ]);
    expect(field('Clave nueva').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText('De 8 a 128 caracteres.')).toBeNull();
    expect(changePasswordAction).not.toHaveBeenCalled();

    type('Clave nueva', 'a'.repeat(129));
    expect(alerts()).toEqual(['Escriba su clave actual.', 'Las dos claves nuevas no son iguales.']);
    await send();
    expect(alerts()).toContain('La clave nueva puede tener hasta 128 caracteres.');
  });

  it('shows the answer of the server about the current password and keeps what was written', async () => {
    changePasswordAction.mockResolvedValue({ ok: false, errors: { current: 'La clave actual no es correcta.' } });
    await renderProfile('TREASURER');
    fill('mala-clave-1', 'clave-nueva-456');
    await send();

    expect(alerts()).toEqual(['La clave actual no es correcta.']);
    expect(field('Clave nueva').value).toBe('clave-nueva-456');
    expect(screen.queryByText('Datos actualizados')).toBeNull();
  });

  it('empties the form and says «Datos actualizados», which leaves on its own after 4 seconds', async () => {
    vi.useFakeTimers();
    await renderProfile('TREASURER');
    fill('clave-segura-123', 'clave-nueva-456');
    await send();

    expect(changePasswordAction).toHaveBeenCalledWith({
      current: 'clave-segura-123',
      next: 'clave-nueva-456',
      repeated: 'clave-nueva-456',
    });
    expect(screen.getByRole('status').textContent).toBe('Datos actualizados');
    for (const label of ['Clave actual', 'Clave nueva', 'Repita la clave nueva']) expect(field(label).value).toBe('');

    act(() => void vi.advanceTimersByTime(3999));
    expect(screen.getByRole('status')).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('while it saves, the fields and the button wait', async () => {
    const finish = held(changePasswordAction);
    await renderProfile('TREASURER');
    fill('clave-segura-123', 'clave-nueva-456');
    await send();

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Guardando…' }).disabled).toBe(true);
    expect(field('Clave actual').disabled).toBe(true);
    await finish();
  });

  it('without connection, says that it did not save', async () => {
    changePasswordAction.mockRejectedValue(new TypeError('Failed to fetch'));
    await renderProfile('TREASURER');
    fill('clave-segura-123', 'clave-nueva-456');
    await send();

    expect(alerts()).toEqual(['No se guardó. Revise la conexión e intente de nuevo.']);
    expect(field('Clave nueva').value).toBe('clave-nueva-456');
  });

  it('a phone opens the form as a screen of its own, and goes back to Perfil', async () => {
    await renderProfile('TREASURER');

    const options = screen.getByRole('navigation', { name: 'Cambiar datos' });
    fireEvent.click(within(options).getByRole('button', { name: /^Cambiar clave/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Cambiar clave' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Perfil' }));
    expect(screen.queryByRole('heading', { level: 1, name: 'Cambiar clave' })).toBeNull();
  });
});

const nameField = () => field('Su nombre');
const saveName = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar nombre' });
const sendName = () => act(async () => void fireEvent.click(saveName()));
const HELP = 'Solo letras, espacios, guion y apóstrofo. De 2 a 80 caracteres.';

describe('Cambiar el nombre (ALF-95)', () => {
  beforeEach(() => {
    changeNameAction.mockImplementation(async (typed: string) => ({ ok: true, name: typed.trim() }));
  });
  afterEach(() => vi.useRealTimers());

  it.each(['TREASURER', 'PASTOR'] as const)('the %s finds their name written, with what it may carry', async (role) => {
    await renderProfile(role);

    expect(nameField().value).toBe('Lucía Vargas');
    expect(nameField().autocomplete).toBe('name');
    expect(screen.getByText(HELP)).toBeTruthy();
    expect(screen.getByText('Así aparece en el libro, en la bitácora y en las actas nuevas.')).toBeTruthy();
  });

  it('the button waits until the name changes', async () => {
    await renderProfile('TREASURER');
    expect(saveName().disabled).toBe(true);

    type('Su nombre', '  Lucía   Vargas ');
    expect(saveName().disabled).toBe(true);
    type('Su nombre', 'Lucía Vargas Ríos');
    expect(saveName().disabled).toBe(false);
    type('Su nombre', 'Lucía Vargas');
    expect(saveName().disabled).toBe(true);
  });

  it('says which rule failed on saving, without asking the server, until it is written again', async () => {
    await renderProfile('TREASURER');
    type('Su nombre', 'Lucía Vargas 2');
    expect(alerts()).toEqual([]);
    await sendName();

    expect(alerts()).toEqual(['El nombre no puede llevar números.']);
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText(HELP)).toBeNull();
    expect(changeNameAction).not.toHaveBeenCalled();

    type('Su nombre', 'Lucía Vargas');
    expect(alerts()).toEqual([]);
    expect(screen.getByText(HELP)).toBeTruthy();
  });

  it('saves, leaves the name as the server kept it and says «Datos actualizados» for 4 seconds', async () => {
    vi.useFakeTimers();
    await renderProfile('TREASURER');
    type('Su nombre', ' Lucía Vargas Ríos ');
    await sendName();

    expect(changeNameAction).toHaveBeenCalledWith(' Lucía Vargas Ríos ');
    expect(nameField().value).toBe('Lucía Vargas Ríos');
    expect(saveName().disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Datos actualizados');
    act(() => void vi.advanceTimersByTime(4000));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the rejection of the server and keeps what was written', async () => {
    changeNameAction.mockResolvedValue({ ok: false, errors: ['El nombre no puede llevar emojis.'] });
    await renderProfile('TREASURER');
    type('Su nombre', 'Lucía Ríos');
    await sendName();

    expect(alerts()).toEqual(['El nombre no puede llevar emojis.']);
    expect(nameField().value).toBe('Lucía Ríos');
  });

  it('while it saves, the field and the button wait', async () => {
    const finish = held(changeNameAction);
    await renderProfile('TREASURER');
    type('Su nombre', 'Lucía Ríos');
    await sendName();

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Guardando…' }).disabled).toBe(true);
    expect(nameField().disabled).toBe(true);
    await finish();
  });

  it('without connection, says that it did not save', async () => {
    changeNameAction.mockRejectedValue(new TypeError('Failed to fetch'));
    await renderProfile('TREASURER');
    type('Su nombre', 'Lucía Ríos');
    await sendName();

    expect(alerts()).toEqual(['No se guardó. Revise la conexión e intente de nuevo.']);
    expect(nameField().value).toBe('Lucía Ríos');
  });

  it('a phone opens it as a screen of its own and comes back to Perfil when saved', async () => {
    await renderProfile('TREASURER');

    const options = screen.getByRole('navigation', { name: 'Cambiar datos' });
    const option = within(options).getByRole('button', { name: /^Cambiar nombre/ });
    expect(option.textContent).toContain('Lucía Vargas');
    fireEvent.click(option);
    expect(screen.getByRole('heading', { level: 1, name: 'Cambiar nombre' })).toBeTruthy();

    type('Su nombre', 'Lucía Ríos');
    await sendName();
    expect(screen.queryByRole('heading', { level: 1, name: 'Cambiar nombre' })).toBeNull();
  });
});
