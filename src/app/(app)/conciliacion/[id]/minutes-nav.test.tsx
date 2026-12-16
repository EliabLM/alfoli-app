import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MinutesNav } from './minutes-nav';

afterEach(cleanup);

const november = { id: 'nov', title: 'Quincena del 30-nov-2026' };
const december = { id: 'dec', title: 'Quincena del 31-dic-2026' };
const opening = { id: 'apertura', title: 'Saldos iniciales' };

const nav = () => screen.getByRole('navigation', { name: 'Otras actas' });
const link = (name: string) => within(nav()).getByRole('link', { name });

describe('MinutesNav', () => {
  it('links to the minutes before and after, saying which one each is', () => {
    render(<MinutesNav neighbours={{ previous: november, next: december }} />);

    const previous = link('Acta anterior: Quincena del 30-nov-2026');
    expect(previous.getAttribute('href')).toBe('/conciliacion/nov');
    expect(previous.textContent).toBe('Acta anterior');
    const next = link('Acta siguiente: Quincena del 31-dic-2026');
    expect(next.getAttribute('href')).toBe('/conciliacion/dec');
    expect(next.textContent).toBe('Acta siguiente');
  });

  it('on the first one, «Acta anterior» is there but off, and leads nowhere', () => {
    render(<MinutesNav neighbours={{ previous: null, next: december }} />);

    const previous = link('No hay un acta anterior');
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(previous.hasAttribute('href')).toBe(false);
    expect(previous.textContent).toBe('Acta anterior');
    expect(link('Acta siguiente: Quincena del 31-dic-2026').hasAttribute('aria-disabled')).toBe(false);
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

    expect(link('Acta anterior: Saldos iniciales').getAttribute('href')).toBe('/conciliacion/apertura');
  });
});
