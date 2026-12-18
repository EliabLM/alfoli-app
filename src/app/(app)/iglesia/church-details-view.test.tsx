import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormState } from '../form-state';
import { ChurchDetailsView } from './church-details-view';

const DETAILS = {
  name: 'Casa de Oración Ejemplo',
  nit: '900.123.456-7',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

const ACCEPTED: FormState = { error: null, done: 1 };

function show(props: Partial<React.ComponentProps<typeof ChurchDetailsView>> = {}) {
  const save = vi.fn(async (_state: FormState, _form: FormData): Promise<FormState> => ACCEPTED);
  render(<ChurchDetailsView details={DETAILS} activeSince="18 de diciembre de 2026" canWrite save={save} {...props} />);
  return save;
}

afterEach(cleanup);

describe('Datos de la iglesia para la tesorera', () => {
  it('abre con el estado activo y su fecha', () => {
    show();

    expect(screen.getByRole('heading', { name: 'Datos de la iglesia', level: 1 })).toBeTruthy();
    const state = within(screen.getByRole('region', { name: 'Estado' }));
    expect(state.getByText('Activa')).toBeTruthy();
    expect(state.getByText('desde el 18 de diciembre de 2026')).toBeTruthy();
  });

  it('muestra cada dato en su campo, con el NIT y el contacto como opcionales', () => {
    show();

    for (const [label, value] of [
      ['Nombre de la iglesia', DETAILS.name],
      [/^NIT/, DETAILS.nit],
      ['Ciudad', DETAILS.city],
      ['Dirección', DETAILS.address],
      ['Teléfono', DETAILS.phone],
      ['Correo', DETAILS.email],
      ['Representante legal o pastor responsable', DETAILS.representative],
      [/^Contacto para consultas y reclamos/, DETAILS.contact],
    ] as const) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
    }
    expect(screen.getByLabelText(/^NIT/).closest('label')?.textContent).toContain('(opcional)');
    expect(screen.getByLabelText(/^Contacto para consultas y reclamos/).closest('label')?.textContent).toContain('(opcional)');
  });

  it('envía lo escrito con «Guardar cambios» y avisa que se guardó', async () => {
    const save = show();

    fireEvent.change(screen.getByLabelText('Ciudad'), { target: { value: 'Cali' } });
    fireEvent.change(screen.getByLabelText(/^NIT/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByText('Se guardaron los datos de la iglesia.');
    const form = save.mock.calls[0][1];
    expect(Object.fromEntries(form.entries())).toEqual({ ...DETAILS, city: 'Cali', nit: '' });
  });

  it('muestra lo que el servicio rechazó y no dice que guardó', async () => {
    const refused = vi.fn(async (): Promise<FormState> => ({ error: 'Escriba la ciudad de la iglesia.', done: 0 }));
    show({ save: refused });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Escriba la ciudad de la iglesia.');
    expect(screen.queryByText('Se guardaron los datos de la iglesia.')).toBeNull();
  });

  it('avisa en ámbar cuando falta el contacto para consultas', () => {
    show({ details: { ...DETAILS, contact: '' } });

    expect(screen.getByText(/Falta el contacto para consultas y reclamos\./)).toBeTruthy();
  });

  it('no avisa cuando el contacto está', () => {
    show();

    expect(screen.queryByText(/Falta el contacto/)).toBeNull();
  });

  it('espera el servidor sin dejar mandar dos veces', async () => {
    let finish: (state: FormState) => void = () => undefined;
    const slow = vi.fn(() => new Promise<FormState>((resolve) => (finish = resolve)));
    show({ save: slow });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect((screen.getByRole('button', { name: /Guardando/ }) as HTMLButtonElement).disabled).toBe(true));
    finish(ACCEPTED);
    await screen.findByText('Se guardaron los datos de la iglesia.');
  });
});

describe('Datos de la iglesia para el pastor', () => {
  it('solo lee: sin campos ni botón, con el aviso de que los cambia la tesorera', () => {
    show({ canWrite: false });

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
    expect(screen.getByText('Usted consulta los datos de la iglesia. Los cambia la tesorera.')).toBeTruthy();
  });

  it('lista cada dato con su valor y dice «Sin NIT» cuando no hay', () => {
    show({ canWrite: false, details: { ...DETAILS, nit: '' } });

    const list = within(screen.getByRole('region', { name: 'Datos' }));
    expect(list.getByText('Pereira')).toBeTruthy();
    expect(list.getByText('Carrera 1 # 2-3')).toBeTruthy();
    expect(list.getByText('Pastor Ejemplo')).toBeTruthy();
    expect(list.getByText('Sin NIT')).toBeTruthy();
  });
});
