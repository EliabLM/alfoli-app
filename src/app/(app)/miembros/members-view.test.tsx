import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PagesRequest } from '../use-pages';
import type { MemberBook } from './items';
import { MembersView, type MemberActions } from './members-view';
import { bookOf, summary } from './test-book';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', async (actual) => ({
  ...(await actual()),
  usePathname: () => '/miembros',
  useSearchParams: () => new URLSearchParams(address.query),
}));

beforeEach(() => {
  address.query = '';
  vi.spyOn(window.history, 'replaceState').mockImplementation((_state, _title, url) => {
    address.query = String(url).split('?')[1] ?? '';
  });
});

const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: async () => [], page: vi.fn() };

function renderMember(name: string) {
  const member = summary(name, { id: 'm-1' });
  render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([member])} canWrite={false} actions={actions} />);
}

const circles = (name: string) =>
  screen.getAllByText(name).map((label) => label.closest('li, tr')?.querySelector('[aria-hidden="true"]')?.textContent);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Miembros: the circle of a member (#102)', () => {
  it('shows only letters for a name with signs', () => {
    renderMember('Ana (hija) Prueba');
    expect(circles('Ana (hija) Prueba')).toEqual(['AH', 'AH']);
  });
});

describe('Miembros: el total de cada miembro (#362)', () => {
  const given = summary('Ana Prueba', { id: 'm-1', titheCount: 3, lastTitheOn: '2026-12-06', total: 1_234_500_000n });
  const nothing = summary('Caleb Prueba', { id: 'm-2' });

  function open(canWrite: boolean) {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([given, nothing])} canWrite={canWrite} actions={actions} />);
  }

  it.each([true, false])('puts the column Total between Último diezmo and Estado (treasurer: %s)', (canWrite) => {
    open(canWrite);
    const headers = within(screen.getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent);

    expect(headers.slice(headers.indexOf('Último diezmo'), headers.indexOf('Estado') + 1)).toEqual(['Último diezmo', 'Total', 'Estado']);
  });

  it.each([true, false])('shows what the member gave in pesos, and a dash when there is nothing (treasurer: %s)', (canWrite) => {
    open(canWrite);
    const table = screen.getByRole('table');
    const column = within(table).getAllByRole('columnheader').findIndex((header) => header.textContent === 'Total');
    const totals = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[column].textContent);

    expect(totals).toEqual(['$12.345.000', '—']);
  });

  it('shows the total in the card of the member on the phone', () => {
    open(false);
    const [withTotal, without] = screen.getAllByRole('listitem');

    expect(within(withTotal).getByText('$12.345.000')).toBeTruthy();
    expect(within(without).getByText('—')).toBeTruthy();
  });

  it('shows the total in the card of the treasurer, next to the edit button', () => {
    open(true);
    const card = screen.getAllByRole('button', { name: 'Editar Ana Prueba' })[0].closest('li')!;

    expect(within(card).getByText('$12.345.000')).toBeTruthy();
  });
});

describe('Miembros: the type after a refused save (#141)', () => {
  const REFUSAL = 'El nombre puede tener hasta 80 caracteres.';
  const refuse = async () => ({ error: REFUSAL, done: 0 });
  const refusing = { ...actions, create: refuse, update: refuse };
  const member = summary('Ana Prueba', { id: 'm-1' });

  async function saveAsFamily(title: string, save: string) {
    const form = screen.getByRole('dialog', { name: title });
    const radio = (name: string) => within(form).getByRole<HTMLInputElement>('radio', { name });
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Prueba Largo' } });
    fireEvent.click(radio('Familia'));
    fireEvent.click(within(form).getByRole('button', { name: save }));
    await within(form).findByText(REFUSAL);
    return { person: radio('Persona').checked, family: radio('Familia').checked };
  }

  const renderView = () => render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([member])} canWrite actions={refusing} />);

  it('keeps the chosen type when creating', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar miembro' })[0]);
    expect(await saveAsFamily('Agregar miembro', 'Agregar miembro')).toEqual({ person: false, family: true });
  });

  it('keeps the chosen type when editing', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar Ana Prueba' })[0]);
    expect(await saveAsFamily('Editar miembro', 'Guardar cambios')).toEqual({ person: false, family: true });
  });
});

describe('Miembros: a company (issue 336)', () => {
  it.each([
    ['creating', 'Agregar miembro', 'Agregar miembro', 'Agregar miembro'],
    ['editing', 'Editar Ana Prueba', 'Editar miembro', 'Guardar cambios'],
  ])('can be chosen when %s, and is what is sent', async (_case, open, title, save) => {
    const sent: unknown[] = [];
    const record = async (_state: unknown, form: FormData) => {
      sent.push(form.get('type'));
      return { error: 'Rechazado.', done: 0 };
    };
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([summary('Ana Prueba', { id: 'm-1' })])} canWrite actions={{ ...actions, create: record, update: record }} />);
    fireEvent.click(screen.getAllByRole('button', { name: open })[0]);
    const form = screen.getByRole('dialog', { name: title });
    expect(within(form).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent)).toEqual(['Persona', 'Familia', 'Empresa']);

    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Ferretería El Tornillo' } });
    fireEvent.click(within(form).getByRole('radio', { name: 'Empresa' }));
    fireEvent.click(within(form).getByRole('button', { name: save }));

    await within(form).findByText('Rechazado.');
    expect(sent).toEqual(['COMPANY']);
  });
});

describe('Miembros: the help names the company (issue 336)', () => {
  const view = (initial: MemberBook) => render(<MembersView churchName="Iglesia de Prueba" initial={initial} canWrite actions={actions} />);

  it('in the description of the screen', () => {
    view(bookOf([summary('Ana Prueba')]));
    expect(screen.getByText('Personas, familias y empresas a las que se les anotan diezmos, tal como van en el libro.')).toBeTruthy();
  });

  it('with an example while there are no members', () => {
    view(bookOf([]));
    expect(screen.getByText(/«Ana Gómez» si es persona, «García Pérez» si es familia, «Ferretería El Tornillo» si es empresa\./)).toBeTruthy();
  });
});

describe('Miembros: the help under the name follows the type (issue 353)', () => {
  const PEOPLE = 'Si es familia, solo los apellidos. Si es empresa, su nombre, como «Ferretería El Tornillo». Solo letras, espacios, guion y apóstrofo.';
  const COMPANY = 'El nombre de la empresa, como «Ferretería El Tornillo S.A.S.». Puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.';

  it.each([
    ['adding', 'Agregar miembro', 'Agregar miembro'],
    ['editing', 'Editar Ana Prueba', 'Editar miembro'],
  ])('when %s', (_case, open, title) => {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([summary('Ana Prueba', { id: 'm-1' })])} canWrite actions={actions} />);
    fireEvent.click(screen.getAllByRole('button', { name: open })[0]);
    const form = within(screen.getByRole('dialog', { name: title }));
    const helpFor = (type: string) => {
      fireEvent.click(form.getByRole('radio', { name: type }));
      return [PEOPLE, COMPANY].filter((text) => form.queryByText(text));
    };

    expect(form.queryByText(PEOPLE)).toBeTruthy();
    expect(helpFor('Empresa')).toEqual([COMPANY]);
    expect(helpFor('Familia')).toEqual([PEOPLE]);
    expect(helpFor('Empresa')).toEqual([COMPANY]);
    expect(helpFor('Persona')).toEqual([PEOPLE]);
  });
});

describe('Miembros: the help belongs to the name field (issue 353)', () => {
  const REFUSAL = 'El nombre puede tener hasta 80 caracteres.';
  const refuse = async () => ({ error: REFUSAL, done: 0 });

  it.each([
    ['adding', 'Agregar miembro', 'Agregar miembro', 'Agregar miembro'],
    ['editing', 'Editar Ana Prueba', 'Editar miembro', 'Guardar cambios'],
  ])('as its description, and so does the refusal, when %s', async (_case, open, title, save) => {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([summary('Ana Prueba', { id: 'm-1' })])} canWrite actions={{ ...actions, create: refuse, update: refuse }} />);
    fireEvent.click(screen.getAllByRole('button', { name: open })[0]);
    const form = within(screen.getByRole('dialog', { name: title }));
    const field = form.getByRole('textbox', { name: 'Nombre como va en el libro' });
    const described = () => document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent;

    fireEvent.click(form.getByRole('radio', { name: 'Empresa' }));
    expect(described()).toBe('El nombre de la empresa, como «Ferretería El Tornillo S.A.S.». Puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.');

    fireEvent.change(field, { target: { value: 'Ferretería Prueba' } });
    fireEvent.click(form.getByRole('button', { name: save }));
    await form.findByText(REFUSAL);
    expect(described()).toBe(REFUSAL);
    expect(form.queryByText(/El nombre de la empresa/)).toBeNull();
  });
});

describe('Miembros: the authorization template (issue 182)', () => {
  const template = () => screen.queryAllByRole('link', { name: 'Descargar plantilla de autorización' });

  it('the treasurer downloads it here, where members are added, even before the first one', () => {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([])} canWrite actions={actions} />);

    expect(template().map((link) => link.getAttribute('href'))).toEqual(['/privacidad/plantilla']);
  });

  it('the pastor does not', () => {
    renderMember('Ana Prueba');

    expect(template()).toEqual([]);
  });

  it('the treasurer does not find it once the legal texts are on: the legend of the envelope replaces it', () => {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([])} canWrite actions={actions} authorizationTemplate={false} />);

    expect(template()).toEqual([]);
  });
});

const members = (from: number, count: number) => Array.from({ length: count }, (_, index) => summary(`Persona ${'abcdefghijklmnopqrstuvwxyz'[from + index]}`));

function open(initial: MemberBook, over: Partial<MemberActions> = {}) {
  const asked: { request: PagesRequest; reply: (value: MemberBook) => Promise<void> }[] = [];
  const page = (request: PagesRequest) =>
    new Promise<MemberBook>((resolve) => {
      asked.push({ request, reply: (value) => act(async () => resolve(value)) });
    });
  render(<MembersView churchName="Iglesia de Prueba" initial={initial} canWrite actions={{ ...actions, ...over, page }} />);
  return asked;
}

const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Buscar por nombre o apellido' });
const type = (value: string) => fireEvent.change(search(), { target: { value } });
const wait = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
const press = (name: string | RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
const listed = () => screen.queryAllByRole('row').slice(1).map((row) => row.querySelector('b')?.textContent);

describe('Miembros: search, state and «Cargar más» (#261)', () => {
  it('writes the search in the address and asks once the typing stops', async () => {
    vi.useFakeTimers();
    const asked = open(bookOf(members(0, 3)));

    type('mu');
    await wait(100);
    type('muno');
    await wait(100);
    expect(asked).toEqual([]);
    await wait(400);

    expect(address.query).toBe('buscar=muno');
    expect(search().value).toBe('muno');
    expect(asked.map(({ request }) => request)).toEqual([{ query: 'buscar=muno' }]);
    await asked[0].reply(bookOf([summary('Persona Muñoz')], { query: 'buscar=muno' }));
    expect(listed()).toEqual(['Persona Muñoz']);
  });

  it('starts with the search and the state of the address', () => {
    address.query = 'buscar=ana&estado=desactivados';
    open(bookOf([summary('Ana Prueba', { active: false })], { query: address.query }));

    expect(search().value).toBe('ana');
    expect(screen.getByRole('button', { name: /^Desactivados · / }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/no aparece al registrar un diezmo nuevo/)).toBeTruthy();
  });

  it('asks at once for a state, and «Quitar filtros» brings everyone back', async () => {
    const asked = open(bookOf(members(0, 3)));

    press(/^Activos · /);
    expect(address.query).toBe('estado=activos');
    expect(asked.map(({ request }) => request)).toEqual([{ query: 'estado=activos' }]);

    press('Quitar filtros');
    expect(address.query).toBe('');
    expect(search().value).toBe('');
  });

  it('adds the next 30 below the ones on screen', async () => {
    const first = bookOf(members(0, 3), { total: 5, nextCursor: 'c-3' });
    const asked = open(first);

    press('Cargar más');
    expect(asked.map(({ request }) => request)).toEqual([{ query: '', after: 'c-3' }]);
    await asked[0].reply(bookOf(members(3, 2), { total: 5 }));

    expect(listed()).toHaveLength(5);
    expect(screen.getByText('5 miembros. No hay más.')).toBeTruthy();
  });

  it('after saving asks for as many as there were, and for the member saved', async () => {
    const update = async () => ({ error: null, done: 1, savedId: 'Persona b' });
    const asked = open(bookOf(members(0, 3)), { update });

    press('Editar Persona b');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' })));

    expect(asked.map(({ request }) => request)).toEqual([{ query: '', size: 3, showing: 'Persona b' }]);
  });

  it('says that nobody matches and offers to add what was typed', () => {
    address.query = 'buscar=Nadie';
    open(bookOf([], { query: address.query, memberCount: 4 }));

    expect(screen.getByText('Ningún miembro coincide con la búsqueda.')).toBeTruthy();
    press('Agregar «Nadie»');
    const form = screen.getByRole('dialog', { name: 'Agregar miembro' });
    expect(within(form).getByRole<HTMLInputElement>('textbox').value).toBe('Nadie');
  });

  it('offers to activate a deactivated member who is not on screen', async () => {
    const create = async () => ({ error: 'Ya hay un miembro con ese nombre, desactivado.', done: 0 });
    const load = vi.fn(async () => [summary('Zoila Prueba', { active: false, titheCount: 2 })]);
    open(bookOf(members(0, 3), { total: 40, nextCursor: 'c-3' }), { create, load });

    press('Agregar miembro');
    const form = screen.getByRole('dialog', { name: 'Agregar miembro' });
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'zoila prueba' } });
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: 'Agregar miembro' })));

    expect(await within(form).findByRole('button', { name: 'Volver a activarlo' })).toBeTruthy();
    expect(within(form).getByText('Desactivado · 2 diezmos')).toBeTruthy();
  });
});

describe('Miembros: lo guardado que queda más abajo de lo que hay en pantalla (#431)', () => {
  const far = summary('Persona z');
  const note = 'Entre los de arriba y el que guardó hay 17 miembros sin cargar.';
  const rows = () => screen.getAllByRole('row').slice(1);
  const cards = () => screen.getAllByRole('listitem');
  const highlighted = (lines: HTMLElement[]) =>
    lines.filter((line) => line.className.includes('bg-new-row')).map((line) => line.textContent?.match(/Persona [a-z]/)?.[0]);

  async function afterSaving(answer: MemberBook) {
    const update = async () => ({ error: null, done: 1, savedId: 'Persona z' });
    const asked = open(bookOf(members(0, 3), { total: 20, nextCursor: 'c-3' }), { update });
    press('Editar Persona b');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' })));
    await asked[0].reply(answer);
    return asked;
  }

  const apart = () => bookOf(members(0, 3), { total: 21, nextCursor: 'c-3', saved: { row: far, position: 20 } });

  it('lo muestra resaltado al final, en la tabla y en el celular, y dice cuántos faltan en medio', async () => {
    await afterSaving(apart());

    expect(listed()).toEqual(['Persona a', 'Persona b', 'Persona c', undefined, 'Persona z']);
    expect(rows().at(-2)!.textContent).toBe(note);
    expect(highlighted(rows())).toEqual(['Persona z']);
    expect(cards().at(-2)!.textContent).toBe(note);
    expect(highlighted(cards())).toEqual(['Persona z']);
    expect(screen.getByText('4 de 21 miembros', { selector: '[role="status"]' })).toBeTruthy();
  });

  it('«Cargar más» lo conserva y lo muestra una sola vez cuando llega a él', async () => {
    const asked = await afterSaving(apart());

    press('Cargar más');
    await asked[1].reply(bookOf(members(3, 3), { total: 21, nextCursor: 'c-6' }));
    expect(listed()).toEqual(['Persona a', 'Persona b', 'Persona c', 'Persona d', 'Persona e', 'Persona f', undefined, 'Persona z']);

    press('Cargar más');
    await asked[2].reply(bookOf([...members(6, 2), far], { total: 21 }));
    expect(listed().filter((name) => name === 'Persona z')).toHaveLength(1);
    expect(screen.queryByText(/sin cargar/)).toBeNull();
    expect(highlighted(rows())).toEqual(['Persona z']);
  });

  it('resalta a quien guardó cuando sí cabe en la página', async () => {
    await afterSaving(bookOf([...members(0, 2), far], { total: 3 }));

    expect(highlighted(rows())).toEqual(['Persona z']);
    expect(highlighted(cards())).toEqual(['Persona z']);
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  const rows = () => [summary('Persona a'), summary('Persona b', { active: false })];
  function openBook() {
    let done = 0;
    const accept = async () => ({ error: null, done: ++done });
    const page = vi.fn(async () => bookOf(rows()));
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf(rows())} canWrite actions={{ ...actions, create: accept, update: accept, change: accept, page }} />);
    return page;
  }
  const reloaded = async (page: ReturnType<typeof openBook>, times: number) => {
    await vi.waitFor(() => expect(page).toHaveBeenCalledTimes(times));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await screen.findAllByRole('button', { name: 'Editar Persona a' });
    expect(page).toHaveBeenCalledTimes(times);
  };

  it.each([
    ['guardar un miembro', 'Persona a', ['Guardar cambios']],
    ['activarlo de nuevo', 'Persona b', ['Volver a activar']],
  ])('%s pide la lista una vez por guardado', async (_, name, buttons) => {
    const page = openBook();

    for (const attempt of [1, 2]) {
      press(`Editar ${name}`);
      for (const button of buttons) press(button);
      await reloaded(page, attempt);
    }
  });

  it('desactivarlo pide la lista una vez por cambio aceptado', async () => {
    const page = openBook();

    for (const attempt of [1, 2]) {
      press('Editar Persona a');
      press('Desactivar miembro');
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Desactivar' }));
      await reloaded(page, attempt);
    }
  });
});

describe('Miembros: abrir el historial (#363)', () => {
  const ana = summary('Ana Prueba', { id: 'm-1' });
  const caleb = summary('Caleb Prueba', { id: 'm-2', active: false });

  function open(canWrite: boolean) {
    render(<MembersView churchName="Iglesia de Prueba" initial={bookOf([ana, caleb])} canWrite={canWrite} actions={actions} />);
  }

  const hrefsOf = (container: HTMLElement) => within(container).getAllByRole('link').map((link) => link.getAttribute('href'));

  it.each([true, false])('opens the history from the card on the phone, as a treasurer or a pastor (treasurer: %s)', (canWrite) => {
    open(canWrite);
    const [first, second] = screen.getAllByRole('listitem');

    expect(hrefsOf(first)).toEqual(['/miembros/m-1']);
    expect(hrefsOf(second)).toEqual(['/miembros/m-2']);
  });

  it.each([true, false])('opens the history from the name in the row on the desktop (treasurer: %s)', (canWrite) => {
    open(canWrite);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);

    expect(rows.map((row) => within(row).getByRole('link', { name: /Prueba/ }).getAttribute('href'))).toEqual(['/miembros/m-1', '/miembros/m-2']);
  });

  it('takes the search and the tab to the history, so that going back keeps them', () => {
    address.query = 'buscar=prueba&estado=activos';
    render(
      <MembersView
        churchName="Iglesia de Prueba"
        initial={bookOf([ana], { query: address.query })}
        canWrite={false}
        actions={actions}
      />,
    );

    expect(hrefsOf(screen.getAllByRole('listitem')[0])).toEqual(['/miembros/m-1?buscar=prueba&estado=activos']);
  });

  it('keeps Editar as a button of its own, outside the link that opens the history', () => {
    open(true);
    const buttons = screen.getAllByRole('button', { name: 'Editar Ana Prueba' });

    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => expect(button.closest('a')).toBeNull());
    expect(screen.getAllByRole('listitem')[0].querySelector('a button')).toBeNull();
  });

  it('opens the form, not the history, when Editar is pressed', () => {
    open(true);

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar Ana Prueba' })[0]);

    expect(screen.getByRole('dialog', { name: 'Editar miembro' })).toBeTruthy();
  });

  it('gives the pastor no Editar', () => {
    open(false);

    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull();
  });
});

describe('Miembros: reclamo en trámite (#376)', () => {
  const claimed = summary('Ana Prueba', { id: 'm-1', claimSince: '2026-12-12' });
  const calm = summary('Caleb Prueba', { id: 'm-2' });
  const BADGE = 'Reclamo en trámite';

  function open({ claims = true, canWrite = true, update = vi.fn(async () => ({ error: null, done: 1 })) } = {}) {
    render(
      <MembersView
        churchName="Iglesia de Prueba"
        initial={bookOf([claimed, calm])}
        canWrite={canWrite}
        claims={claims}
        actions={{ ...actions, update, page: vi.fn(async () => bookOf([claimed, calm])) }}
      />,
    );
    return update;
  }

  it('marks the member in the card on the phone and in the table, and nobody else', () => {
    open();
    const [card] = screen.getAllByRole('listitem');
    const row = within(screen.getByRole('table')).getAllByRole('row')[1];

    expect(within(card).getByText(BADGE)).toBeTruthy();
    expect(within(row).getByText(BADGE)).toBeTruthy();
    expect(screen.getAllByText(BADGE)).toHaveLength(2);
  });

  it('shows the mark to a pastor too', () => {
    open({ canWrite: false });

    expect(screen.getAllByText(BADGE)).toHaveLength(2);
  });

  it('shows nothing while the flag is off', () => {
    open({ claims: false });

    expect(screen.queryByText(BADGE)).toBeNull();
  });

  it('offers the switch in «Editar miembro», on for a marked member and off for another', () => {
    open();
    press('Editar Ana Prueba');
    const on = within(screen.getByRole('dialog', { name: 'Editar miembro' })).getByRole<HTMLInputElement>('checkbox', { name: BADGE });
    expect(on.checked).toBe(true);
    cleanup();

    open();
    press('Editar Caleb Prueba');
    expect(within(screen.getByRole('dialog', { name: 'Editar miembro' })).getByRole<HTMLInputElement>('checkbox', { name: BADGE }).checked).toBe(false);
  });

  it('has no switch while the flag is off, nor when adding a member', () => {
    open({ claims: false });
    press('Editar Ana Prueba');
    expect(screen.queryByRole('checkbox', { name: BADGE })).toBeNull();
    cleanup();

    open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar miembro' })[0]);
    expect(screen.queryByRole('checkbox', { name: BADGE })).toBeNull();
  });

  it('sends the mark with the edit, so that a cleared switch is told apart from no switch', async () => {
    const update = open();
    press('Editar Ana Prueba');
    const form = screen.getByRole('dialog', { name: 'Editar miembro' });
    fireEvent.click(within(form).getByRole('checkbox', { name: BADGE }));
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const sent = (update.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(sent.get('claimShown')).toBe('1');
    expect(sent.get('claim')).toBeNull();
  });

  it('sends the switch on when the treasurer marks the member', async () => {
    const update = open();
    press('Editar Caleb Prueba');
    const form = screen.getByRole('dialog', { name: 'Editar miembro' });
    fireEvent.click(within(form).getByRole('checkbox', { name: BADGE }));
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const sent = (update.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(sent.get('claimShown')).toBe('1');
    expect(sent.get('claim')).toBe('on');
  });

  it('does not tell the service about the mark while the flag is off', async () => {
    const update = open({ claims: false });
    press('Editar Ana Prueba');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Editar miembro' })).getByRole('button', { name: 'Guardar cambios' }));

    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect((update.mock.calls[0] as unknown as [unknown, FormData])[1].get('claimShown')).toBeNull();
  });
});
