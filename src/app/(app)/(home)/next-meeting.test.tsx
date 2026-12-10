import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { NextMeeting } from '@/domain/home';
import { NextMeetingBlock } from './next-meeting';

afterEach(cleanup);

/** Invented figures: never those of the pilot church. */
const NEXT: NextMeeting = {
  fortnight: 'Quincena del 31 de diciembre',
  skippedWarning: null,
  pending: { tithes: 118_000_000n, offerings: 31_200_000n, total: 149_200_000n, count: '12 diezmos y 4 ofrendas registrados, aún sin conciliar.' },
  open: null,
  nextStep: null,
};

function show(nextMeeting: Partial<NextMeeting> = {}, canWrite = true) {
  render(<NextMeetingBlock nextMeeting={{ ...NEXT, ...nextMeeting }} canWrite={canWrite} />);
  return screen.getByRole('region', { name: 'Para la próxima reunión' });
}

const links = (block: HTMLElement) =>
  within(block)
    .queryAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);

describe('Para la próxima reunión (issue 182)', () => {
  it('shows the fortnight and the pending tithe, offering and total, with how many there are', () => {
    const block = show();

    expect(within(block).getByText('Quincena del 31 de diciembre')).toBeTruthy();
    const figures = within(block)
      .getAllByRole('definition')
      .map((figure) => [figure.previousElementSibling?.textContent, figure.textContent]);
    expect(figures).toEqual([
      ['Diezmo', '$1.180.000'],
      ['Ofrenda', '$312.000'],
      ['Total', '$1.492.000'],
    ]);
    expect(within(block).getByText('12 diezmos y 4 ofrendas registrados, aún sin conciliar.')).toBeTruthy();
  });

  it('warns of the skipped fortnights', () => {
    const block = show({ skippedWarning: 'Quedó sin conciliación la quincena del 30 de noviembre.' });

    expect(within(block).getByRole('status').textContent).toBe('Quedó sin conciliación la quincena del 30 de noviembre.');
  });

  it('without a reconciliation open, the treasurer registers a tithe or starts the count', () => {
    expect(links(show())).toEqual([
      ['Registrar diezmo', '/libro?registrar=diezmo'],
      ['Empezar conteo', '/conciliacion'],
    ]);
  });

  it('with one open, says so and offers to go on with it', () => {
    const block = show({ open: { id: 'r-1', label: 'Conciliación en curso: quincena del 31 de diciembre' } });

    expect(within(block).getByText('Conciliación en curso: quincena del 31 de diciembre')).toBeTruthy();
    expect(links(block)).toEqual([
      ['Continuar', '/conciliacion'],
      ['Registrar diezmo', '/libro?registrar=diezmo'],
    ]);
  });

  it('the pastor reads the same, without buttons', () => {
    const block = show({ open: { id: 'r-1', label: 'Conciliación en curso: quincena del 31 de diciembre' } }, false);

    expect(within(block).getByText('$1.492.000')).toBeTruthy();
    expect(within(block).getByText('Conciliación en curso: quincena del 31 de diciembre')).toBeTruthy();
    expect(within(block).queryAllByRole('link')).toEqual([]);
    expect(within(block).queryAllByRole('button')).toEqual([]);
  });

  it('with nothing registered, says so instead of the figures', () => {
    const block = show({ pending: null });

    expect(within(block).getByText('Aún no hay nada registrado para esta quincena.')).toBeTruthy();
    expect(within(block).queryAllByRole('definition')).toEqual([]);
  });

  it('a new church is told the next step', () => {
    const block = show({ pending: null, nextStep: 'Registre los diezmos de la quincena y haga el primer conteo.' });

    expect(within(block).getByText('Registre los diezmos de la quincena y haga el primer conteo.')).toBeTruthy();
    expect(within(block).queryByText('Aún no hay nada registrado para esta quincena.')).toBeNull();
  });
});
