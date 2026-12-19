import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { publicDocument, type PublicDocumentFields } from '@/domain/public-documents';
import { PublicDocument } from './public-document';

afterEach(cleanup);

const fields: PublicDocumentFields = {
  church: {
    name: 'Iglesia Monte de Prueba',
    nit: '900.000.000-1',
    city: 'Ciudad de Prueba',
    address: 'Calle 1 # 2-3',
    phone: '300 000 0000',
    email: 'iglesia@ejemplo.test',
    representative: 'Pastor Ejemplo',
    contact: 'consultas@ejemplo.test',
  },
  alfoli: { address: 'Carrera 9 # 8-7', city: 'Villa Ejemplo', phone: '601 000 0000', email: 'alfoli@ejemplo.test' },
  links: { churchPolicy: 'https://alfoli.example/p/k7m2x9qa3b', alfoliPolicy: 'https://alfoli.example/aviso-de-privacidad' },
};

describe('the public policy of a church', () => {
  const show = () => render(<PublicDocument document={publicDocument('CHURCH_POLICY', fields)} />);

  it('has one title, the name of the church in it', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Política de tratamiento de datos personales de Iglesia Monte de Prueba');
  });

  it('has an index of its twelve sections that jumps to each one', () => {
    show();
    const index = screen.getByRole('navigation', { name: 'En esta página' });
    const links = within(index).getAllByRole('link');
    expect(links).toHaveLength(12);
    expect(links[0].textContent).toBe('1. Quién es responsable de sus datos');
    expect(links[0].getAttribute('href')).toBe('#seccion-1');
    expect(document.getElementById('seccion-1')?.tagName).toBe('H2');
    expect(document.getElementById('seccion-12')?.textContent).toBe('12. Cambios a esta política');
  });

  it('shows the data of the church and its address as a link', () => {
    show();
    expect(screen.getAllByText('Pastor Ejemplo', { exact: false }).length).toBeGreaterThan(0);
    const link = screen.getByRole('link', { name: 'https://alfoli.example/p/k7m2x9qa3b' });
    expect(link.getAttribute('href')).toBe('https://alfoli.example/p/k7m2x9qa3b');
  });

  it('asks for no session: it has no menu, no button and no form', () => {
    show();
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });
});

describe('the public terms', () => {
  it('lists the parts and the clauses, the clauses under their part', () => {
    render(<PublicDocument document={publicDocument('TERMS', { ...fields, church: null })} />);
    const links = within(screen.getByRole('navigation', { name: 'En esta página' })).getAllByRole('link');
    expect(links[0].textContent).toBe('Parte 1. Términos de servicio');
    expect(links[0].closest('li')?.getAttribute('data-level')).toBe('2');
    expect(links[1].closest('li')?.getAttribute('data-level')).toBe('3');
  });

  it('marks the party that is not known as a blank to fill', () => {
    render(<PublicDocument document={publicDocument('TERMS', { ...fields, church: null })} />);
    expect(document.querySelector('[data-field="blank"]')?.textContent).toMatch(/^\[/);
  });
});

describe('the public notice of Alfolí', () => {
  it('has a single title and the policy under its own heading', () => {
    render(<PublicDocument document={publicDocument('ALFOLI', fields)} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.getElementById('politica')?.tagName).toBe('H2');
    expect(document.getElementById('aviso')?.tagName).toBe('H1');
  });
});
