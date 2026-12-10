import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MinutesNav } from './minutes-nav';

afterEach(cleanup);

const november = { id: 'nov', fortnight: '2026-11-30', opening: false };
const december = { id: 'dec', fortnight: '2026-12-31', opening: false };
const opening = { id: 'apertura', fortnight: '2026-09-30', opening: true };

const nav = () => screen.getByRole('navigation', { name: 'Otras actas' });
const link = (name: string) => within(nav()).getByRole('link', { name });

describe('MinutesNav', () => {
  it('links to the minutes before and after, saying which one each is', () => {
    render(<MinutesNav neighbours={{ previous: november, next: december }} />);

    const previous = link('Acta anterior: quincena del 30 de noviembre');
    expect(previous.getAttribute('href')).toBe('/conciliacion/nov');
    expect(previous.textContent).toBe('Acta anterior');
    const next = link('Acta siguiente: quincena del 31 de diciembre');
    expect(next.getAttribute('href')).toBe('/conciliacion/dec');
    expect(next.textContent).toBe('Acta siguiente');
  });

  it('on the first one, «Acta anterior» is there but off, and leads nowhere', () => {
    render(<MinutesNav neighbours={{ previous: null, next: december }} />);

    const previous = link('No hay un acta anterior');
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(previous.hasAttribute('href')).toBe(false);
    expect(previous.textContent).toBe('Acta anterior');
    expect(link('Acta siguiente: quincena del 31 de diciembre').hasAttribute('aria-disabled')).toBe(false);
  });

  it('on the last one, «Acta siguiente» is there but off', () => {
    render(<MinutesNav neighbours={{ previous: november, next: null }} />);

    const next = link('No hay un acta siguiente');
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(next.hasAttribute('href')).toBe(false);
    expect(next.textContent).toBe('Acta siguiente');
  });

  it('calls the opening one by what it holds', () => {
    render(<MinutesNav neighbours={{ previous: opening, next: null }} />);

    expect(link('Acta anterior: saldos iniciales').getAttribute('href')).toBe('/conciliacion/apertura');
  });
});
