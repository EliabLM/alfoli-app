import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstSteps, type FirstStepsData } from '@/domain/first-steps';
import type { FormState } from '../form-state';
import { FirstStepsCard } from './first-steps-card';

afterEach(cleanup);

const DETAILS = {
  name: 'Casa de Oración Ejemplo',
  nit: '',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

const NOTHING: FirstStepsData = {
  hasOpeningBalance: false,
  hasPastorInvitation: false,
  details: { ...DETAILS, city: '', address: '', phone: '', email: '', representative: '', contact: '' },
  legendDownloaded: false,
};

const ALL = new Set(['church-details', 'envelope-legend']);

const closed = (): FormState => ({ error: null, done: Date.now() });

function show(data: Partial<FirstStepsData> = {}, { enabled = ALL, close = vi.fn(async () => closed()) } = {}) {
  render(<FirstStepsCard view={firstSteps({ ...NOTHING, ...data })} enabled={enabled} close={close} />);
  return { close, card: within(screen.getByRole('region', { name: 'Primeros pasos' })) };
}

describe('la tarjeta de primeros pasos', () => {
  it('no pinta nada sin guía: el pastor, el flag apagado o la guía cerrada', () => {
    const { container } = render(<FirstStepsCard view={null} enabled={ALL} close={vi.fn()} />);

    expect(container.textContent).toBe('');
  });

  it('muestra los cuatro pasos sin marcar, el avance en 0 de 4 y la barra vacía', () => {
    const { card } = show();

    expect(card.getByText('0 de 4 hechos. Cada uno se marca solo cuando lo hace.')).toBeTruthy();
    expect(card.getAllByRole('listitem').map((item) => within(item).getAllByText(/.+/)[1].textContent)).toEqual([
      'Registrar el saldo inicial',
      'Invitar a los pastores',
      'Completar el contacto de la iglesia',
      'Descargar la leyenda del sobre',
    ]);
    expect(card.getByRole('progressbar', { name: 'Avance de los primeros pasos' }).getAttribute('aria-valuenow')).toBe('0');
    expect(card.queryByText('Hecho')).toBeNull();
  });

  it('cada paso sin hacer lleva a donde se hace', () => {
    const { card } = show();

    expect(card.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Cargar saldos', '/conciliacion'],
      ['Invitar', '/equipo'],
      ['Completar', '/iglesia'],
      ['Descargar', '/leyenda'],
    ]);
  });

  it('un paso hecho se marca, deja de llevar a otra parte y dice «Hecho» a quien lee en voz alta', () => {
    const { card } = show({ hasOpeningBalance: true, legendDownloaded: true });

    expect(card.getByText('2 de 4 hechos. Cada uno se marca solo cuando lo hace.')).toBeTruthy();
    expect(card.getByRole('progressbar', { name: 'Avance de los primeros pasos' }).getAttribute('aria-valuenow')).toBe('50');
    expect(card.getAllByText('Hecho')).toHaveLength(2);
    expect(card.getAllByRole('link').map((link) => link.textContent)).toEqual(['Invitar', 'Completar']);
  });

  it('esconde el enlace de un paso cuya pantalla aún está apagada', () => {
    const { card } = show({}, { enabled: new Set() });

    expect(card.getAllByRole('link').map((link) => link.textContent)).toEqual(['Cargar saldos', 'Invitar']);
  });

  it('con los cuatro hechos sigue a la vista y ofrece cerrar la guía', () => {
    const { card } = show({ hasOpeningBalance: true, hasPastorInvitation: true, details: DETAILS, legendDownloaded: true });

    expect(card.getByText('4 de 4 hechos. Cada uno se marca solo cuando lo hace.')).toBeTruthy();
    expect(card.getByText('Listo: su iglesia ya está lista para la primera reunión. Puede cerrar esta guía.')).toBeTruthy();
    expect(card.getByRole('button', { name: 'Cerrar la guía' })).toBeTruthy();
    expect(card.queryAllByRole('link')).toEqual([]);
  });

  it('sin los cuatro hechos no hay botón de «Cerrar la guía», solo la ×', () => {
    const { card } = show();

    expect(card.queryByRole('button', { name: 'Cerrar la guía' })).toBeNull();
    expect(card.getByRole('button', { name: 'Cerrar la guía de primeros pasos' })).toBeTruthy();
  });

  it('la × cierra la guía, la quita y avisa que no vuelve', async () => {
    const { close } = show();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar la guía de primeros pasos' }));

    await screen.findByText('Cerró la guía. No volverá a aparecer.');
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: 'Primeros pasos' })).toBeNull();
  });

  it('si el servidor la rechaza, dice por qué y la deja a la vista', async () => {
    const close = vi.fn(async (): Promise<FormState> => ({ error: 'Solo el tesorero puede hacer cambios.', done: 0 }));
    const { card } = show({}, { close });

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar la guía de primeros pasos' }));

    await waitFor(() => expect(card.getByRole('alert').textContent).toBe('Solo el tesorero puede hacer cambios.'));
    expect(screen.queryByText('Cerró la guía. No volverá a aparecer.')).toBeNull();
  });
});
